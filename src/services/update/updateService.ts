import { Linking, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';

const DISMISSED_VERSION_KEY = '@blinzo_dismissed_update_version';
const DEFAULT_ANDROID_PACKAGE = 'com.blinzo.raj';

export interface UpdateInfo {
  available: boolean;
  currentVersion: string;
  latestVersion: string;
  releaseNotes?: string;
  forceUpdate?: boolean;
  storeUrl: string;
  source: 'play_core' | 'remote_manifest' | 'none';
}

interface RemoteUpdatePayload {
  latestVersion?: string;
  version?: string;
  forceUpdate?: boolean;
  releaseNotes?: string;
  storeUrl?: string;
}

interface NativeInAppUpdatesModule {
  AppUpdateType?: {
    IMMEDIATE: number;
    FLEXIBLE: number;
  };
  checkForUpdate?: () => Promise<{
    updateAvailable?: boolean;
    shouldUpdate?: boolean;
    storeVersion?: string;
    availableVersionCode?: number;
  }>;
  startUpdate?: (options?: { updateType?: number }) => Promise<unknown>;
  default?: NativeInAppUpdatesModule;
}

function getCurrentVersion(): string {
  return Constants.expoConfig?.version ?? '1.0.0';
}

function getAndroidPackage(): string {
  return Constants.expoConfig?.android?.package ?? DEFAULT_ANDROID_PACKAGE;
}

function getPlayStoreUrl(pkg = getAndroidPackage()): string {
  return `https://play.google.com/store/apps/details?id=${encodeURIComponent(pkg)}`;
}

function isExpoGo(): boolean {
  return Constants.appOwnership === 'expo';
}

function isSafeHttpsUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function getRemoteUpdateUrl(): string | null {
  const extra = Constants.expoConfig?.extra as { updateCheckUrl?: string } | undefined;
  const url = extra?.updateCheckUrl;
  if (typeof url !== 'string') return null;
  const trimmed = url.trim();
  return trimmed.length > 0 && isSafeHttpsUrl(trimmed) ? trimmed : null;
}

export function isNewerVersion(remote: string, current: string): boolean {
  const rParts = remote.replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const cParts = current.replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const len = Math.max(rParts.length, cParts.length);

  for (let i = 0; i < len; i++) {
    const r = rParts[i] ?? 0;
    const c = cParts[i] ?? 0;
    if (r > c) return true;
    if (r < c) return false;
  }
  return false;
}

function loadNativeInAppUpdates(): NativeInAppUpdatesModule | null {
  if (Platform.OS !== 'android' || isExpoGo()) return null;
  try {
    // Dynamic require so Expo Go, iOS, and Web never crash when the native module isn't linked.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('expo-in-app-updates') as NativeInAppUpdatesModule;
    return mod?.default ?? mod ?? null;
  } catch {
    return null;
  }
}

class UpdateServiceImpl {
  public getCurrentVersion(): string {
    return getCurrentVersion();
  }

  public getPlayStoreUrl(): string {
    return getPlayStoreUrl();
  }

  public async openPlayStore(customUrl?: string): Promise<void> {
    const pkg = getAndroidPackage();
    const fallbackUrl = getPlayStoreUrl(pkg);
    const webUrl = customUrl && isSafeHttpsUrl(customUrl) ? customUrl : fallbackUrl;

    if (Platform.OS === 'android') {
      const marketUrl = `market://details?id=${encodeURIComponent(pkg)}`;
      try {
        const canOpenMarket = await Linking.canOpenURL(marketUrl);
        if (canOpenMarket) {
          await Linking.openURL(marketUrl);
          return;
        }
      } catch {
        // Fall through to HTTPS Play Store link
      }
    }

    try {
      await Linking.openURL(webUrl);
    } catch {
      // Non-fatal if no browser/store handler is available
    }
  }

  public async dismissVersion(version: string): Promise<void> {
    try {
      await AsyncStorage.setItem(DISMISSED_VERSION_KEY, version);
    } catch {
      // Non-fatal
    }
  }

  private async isVersionDismissed(version: string): Promise<boolean> {
    try {
      const skipped = await AsyncStorage.getItem(DISMISSED_VERSION_KEY);
      return skipped === version;
    } catch {
      return false;
    }
  }

  public async checkForUpdate(options?: {
    ignoreDismissed?: boolean;
  }): Promise<UpdateInfo> {
    const currentVersion = getCurrentVersion();
    const storeUrl = getPlayStoreUrl();

    // 1. Native Google Play In-App Updates (works in EAS/Play Store Android builds)
    const nativeMod = loadNativeInAppUpdates();
    if (nativeMod?.checkForUpdate) {
      try {
        const result = await nativeMod.checkForUpdate();
        const available = Boolean(result?.updateAvailable || result?.shouldUpdate);
        if (available) {
          const latestVersion =
            result.storeVersion ??
            (result.availableVersionCode ? `build-${result.availableVersionCode}` : 'New');
          if (!options?.ignoreDismissed && (await this.isVersionDismissed(latestVersion))) {
            return { available: false, currentVersion, latestVersion, storeUrl, source: 'none' };
          }
          return {
            available: true,
            currentVersion,
            latestVersion,
            releaseNotes: 'A new version of Blinzo is available on Google Play with the latest games and improvements.',
            forceUpdate: false,
            storeUrl,
            source: 'play_core',
          };
        }
      } catch {
        // Native check may fail on sideloaded/debug builds — fall through to remote manifest
      }
    }

    // 2. Optional remote JSON manifest (configured via app.json extra.updateCheckUrl)
    const remoteUrl = getRemoteUpdateUrl();
    if (remoteUrl) {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 4500);
        const res = await fetch(remoteUrl, { signal: controller.signal });
        clearTimeout(timer);

        if (res.ok) {
          const data = (await res.json()) as RemoteUpdatePayload;
          const latestVersion = data.latestVersion ?? data.version;
          if (latestVersion && isNewerVersion(latestVersion, currentVersion)) {
            const forceUpdate = Boolean(data.forceUpdate);
            if (
              !forceUpdate &&
              !options?.ignoreDismissed &&
              (await this.isVersionDismissed(latestVersion))
            ) {
              return { available: false, currentVersion, latestVersion, storeUrl, source: 'none' };
            }
            return {
              available: true,
              currentVersion,
              latestVersion,
              releaseNotes:
                data.releaseNotes ??
                'Update Blinzo on Google Play for new improvements, smoother gameplay, and bug fixes.',
              forceUpdate,
              storeUrl:
                data.storeUrl && isSafeHttpsUrl(data.storeUrl) ? data.storeUrl : storeUrl,
              source: 'remote_manifest',
            };
          }
        }
      } catch {
        // Non-fatal offline or timeout
      }
    }

    return {
      available: false,
      currentVersion,
      latestVersion: currentVersion,
      storeUrl,
      source: 'none',
    };
  }

  public async startUpdate(info: UpdateInfo): Promise<void> {
    if (info.source === 'play_core') {
      const nativeMod = loadNativeInAppUpdates();
      if (nativeMod?.startUpdate) {
        try {
          const updateType = info.forceUpdate
            ? nativeMod.AppUpdateType?.IMMEDIATE ?? 1
            : nativeMod.AppUpdateType?.FLEXIBLE ?? 0;
          await nativeMod.startUpdate({ updateType });
          return;
        } catch {
          // Fall back to opening the Play Store page directly
        }
      }
    }
    await this.openPlayStore(info.storeUrl);
  }
}

export const UpdateService = new UpdateServiceImpl();
