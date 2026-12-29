import { Platform } from 'react-native';
import { createAudioPlayer, AudioPlayer } from 'expo-audio';
import * as Haptics from 'expo-haptics';
import { AppSettings } from '@/types';

export type SoundEffectType =
  | 'tap'
  | 'select'
  | 'coin'
  | 'success'
  | 'victory'
  | 'gameover'
  | 'jump'
  | 'whoosh'
  | 'pop';

const SFX_ASSETS: Record<SoundEffectType, number> = {
  tap: require('../../../assets/sfx/tap.wav'),
  select: require('../../../assets/sfx/tap.wav'),
  coin: require('../../../assets/sfx/coin.wav'),
  success: require('../../../assets/sfx/success.wav'),
  victory: require('../../../assets/sfx/victory.wav'),
  gameover: require('../../../assets/sfx/gameover.wav'),
  jump: require('../../../assets/sfx/jump.wav'),
  whoosh: require('../../../assets/sfx/whoosh.wav'),
  pop: require('../../../assets/sfx/pop.wav'),
};

class AudioServiceImpl {
  private settings: AppSettings = {
    soundEnabled: true,
    musicEnabled: true,
    hapticsEnabled: true,
    graphicsQuality: 'full_hd',
    targetFps: 60,
  };

  private webCtx: AudioContext | null = null;
  private nativePlayers: Partial<Record<SoundEffectType, AudioPlayer>> = {};
  private lastSoundAt: Partial<Record<SoundEffectType, number>> = {};
  private lastHapticAt = 0;

  public updateSettings(settings: AppSettings) {
    this.settings = settings;
  }

  private getWebAudioContext(): AudioContext | null {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return null;
    if (!this.webCtx) {
      const Ctor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (Ctor) {
        this.webCtx = new Ctor();
      }
    }
    if (this.webCtx && this.webCtx.state === 'suspended') {
      this.webCtx.resume().catch(() => {});
    }
    return this.webCtx;
  }

  private playWebTone(effect: SoundEffectType): void {
    const ctx = this.getWebAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const playNote = (
      freqStart: number,
      freqEnd: number,
      startOffset: number,
      duration: number,
      gainPeak = 0.14
    ) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freqStart, now + startOffset);
      if (freqEnd !== freqStart) {
        osc.frequency.exponentialRampToValueAtTime(
          Math.max(40, freqEnd),
          now + startOffset + duration
        );
      }
      gain.gain.setValueAtTime(0.001, now + startOffset);
      gain.gain.linearRampToValueAtTime(gainPeak, now + startOffset + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.001, now + startOffset + duration);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + duration + 0.01);
    };

    switch (effect) {
      case 'tap':
        playNote(620, 420, 0, 0.045, 0.12);
        break;
      case 'select':
        playNote(700, 880, 0, 0.06, 0.13);
        break;
      case 'coin':
        playNote(988, 988, 0, 0.06, 0.14);
        playNote(1319, 1319, 0.06, 0.14, 0.14);
        break;
      case 'success':
        playNote(523, 523, 0, 0.07, 0.13);
        playNote(659, 659, 0.07, 0.07, 0.13);
        playNote(784, 784, 0.14, 0.12, 0.14);
        break;
      case 'victory':
        playNote(523, 523, 0, 0.08, 0.14);
        playNote(659, 659, 0.08, 0.08, 0.14);
        playNote(784, 784, 0.16, 0.08, 0.14);
        playNote(1046, 1046, 0.24, 0.22, 0.16);
        break;
      case 'gameover':
        playNote(340, 170, 0, 0.24, 0.14);
        break;
      case 'jump':
        playNote(320, 680, 0, 0.11, 0.14);
        break;
      case 'whoosh':
        playNote(480, 920, 0, 0.08, 0.12);
        break;
      case 'pop':
        playNote(760, 320, 0, 0.055, 0.15);
        break;
    }
  }

  public preloadCommon(): void {
    if (Platform.OS === 'web') return;
    try {
      const common: SoundEffectType[] = ['tap', 'select', 'coin', 'pop', 'whoosh'];
      for (const effect of common) {
        if (!this.nativePlayers[effect]) {
          this.nativePlayers[effect] = createAudioPlayer(SFX_ASSETS[effect]);
        }
      }
    } catch {
      // Non-fatal if native audio is unavailable
    }
  }

  public releaseAll(): void {
    for (const key of Object.keys(this.nativePlayers) as SoundEffectType[]) {
      const p = this.nativePlayers[key];
      if (p) {
        try {
          p.remove?.();
        } catch {
          // Non-fatal
        }
      }
    }
    this.nativePlayers = {};
  }

  private playNativeClip(effect: SoundEffectType): void {
    try {
      let player = this.nativePlayers[effect];
      if (!player) {
        player = createAudioPlayer(SFX_ASSETS[effect]);
        this.nativePlayers[effect] = player;
      }
      const seekRes = player.seekTo(0);
      if (seekRes && typeof (seekRes as Promise<void>).then === 'function') {
        (seekRes as Promise<void>)
          .then(() => {
            try {
              player?.play();
            } catch {
              // Non-fatal
            }
          })
          .catch(() => {
            // Re-create player if ExoPlayer/Media3 dropped it
            try {
              player?.remove?.();
            } catch {
              // Ignore
            }
            delete this.nativePlayers[effect];
          });
      } else {
        player.play();
      }
    } catch {
      delete this.nativePlayers[effect];
    }
  }

  public async playHaptic(
    style: 'light' | 'medium' | 'heavy' | 'success' | 'warning' | 'error' = 'light'
  ): Promise<void> {
    if (!this.settings.hapticsEnabled || Platform.OS === 'web') return;
    try {
      switch (style) {
        case 'light':
          await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          break;
        case 'medium':
          await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
          break;
        case 'heavy':
          await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
          break;
        case 'success':
          await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          break;
        case 'warning':
          await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
          break;
        case 'error':
          await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
          break;
      }
    } catch {
      // Haptics may not be supported on all devices/simulators.
    }
  }

  public playEffect(effect: SoundEffectType): void {
    const now = Date.now();
    const last = this.lastSoundAt[effect] ?? 0;
    if (now - last < 28) return;
    this.lastSoundAt[effect] = now;

    if (this.settings.soundEnabled) {
      if (Platform.OS === 'web') {
        this.playWebTone(effect);
      } else {
        this.playNativeClip(effect);
      }
    }

    if (now - this.lastHapticAt < 50) return;
    this.lastHapticAt = now;

    if (effect === 'tap') {
      void this.playHaptic('light');
    } else if (effect === 'select' || effect === 'coin') {
      void this.playHaptic('medium');
    } else if (effect === 'success' || effect === 'victory') {
      void this.playHaptic('success');
    } else if (effect === 'gameover') {
      void this.playHaptic('error');
    }
  }
}

export const AudioService = new AudioServiceImpl();
