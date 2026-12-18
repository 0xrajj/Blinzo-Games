import { Dimensions, PixelRatio, Platform } from 'react-native';
import { GraphicsQuality, TargetFps } from '@/types';

export interface DeviceDisplayProfile {
  physicalWidth: number;
  physicalHeight: number;
  pixelRatio: number;
  maxFps: TargetFps;
  availableFps: TargetFps[];
  recommendedGraphics: GraphicsQuality;
  deviceTierLabel: string;
}

export function getDeviceDisplayProfile(measuredHz?: number): DeviceDisplayProfile {
  const { width, height } = Dimensions.get('screen');
  const dpr = PixelRatio.get();
  const physicalWidth = Math.round(Math.min(width, height) * dpr);
  const physicalHeight = Math.round(Math.max(width, height) * dpr);

  let maxFps: TargetFps = 60;
  if (measuredHz && measuredHz >= 105) {
    maxFps = 120;
  } else if (measuredHz && measuredHz >= 78) {
    maxFps = 90;
  } else if (Platform.OS === 'android') {
    const api = typeof Platform.Version === 'number' ? Platform.Version : 30;
    if (api >= 30 && dpr >= 2.5) maxFps = 120;
    else if (api >= 28 && dpr >= 2.0) maxFps = 90;
  } else if (Platform.OS === 'ios') {
    maxFps = dpr >= 3 ? 120 : 60;
  } else if (Platform.OS === 'web') {
    maxFps = 120;
  }

  const availableFps: TargetFps[] =
    maxFps === 120 ? [60, 90, 120] : maxFps === 90 ? [60, 90] : [60];

  const recommendedGraphics: GraphicsQuality =
    physicalWidth >= 1200 || dpr >= 3
      ? 'ultra_hd'
      : physicalWidth >= 900 || dpr >= 2
        ? 'full_hd'
        : 'hd';

  const deviceTierLabel =
    maxFps === 120
      ? 'Flagship High-Refresh Device'
      : maxFps === 90
        ? 'Smooth Mid-High Device'
        : 'Standard 60Hz Device';

  return {
    physicalWidth,
    physicalHeight,
    pixelRatio: Number(dpr.toFixed(1)),
    maxFps,
    availableFps,
    recommendedGraphics,
    deviceTierLabel,
  };
}

/** Measures actual display refresh rate via a short 12-frame rAF sample */
export function measureDisplayHz(onMeasured: (hz: number) => void): () => void {
  let cancelled = false;
  let rafId: number | null = null;
  let count = 0;
  let start = 0;

  const step = (now: number) => {
    if (cancelled) return;
    if (count === 0) start = now;
    count += 1;
    if (count < 14) {
      rafId = requestAnimationFrame(step);
    } else {
      const elapsed = now - start;
      if (elapsed > 0) {
        const hz = Math.round(((count - 1) * 1000) / elapsed);
        onMeasured(hz);
      }
    }
  };

  rafId = requestAnimationFrame(step);
  return () => {
    cancelled = true;
    if (rafId !== null) cancelAnimationFrame(rafId);
  };
}
