import React, { useEffect, useState } from 'react';
import { Alert, Linking, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { AnimatedScreen, BouncyButton, BlinzoHeader, UniverseBackground } from '@/components';
import { useBlinzo } from '@/context/BlinzoContext';
import { useSmoothScrollToTop } from '@/hooks/useSmoothScrollToTop';
import { AudioService } from '@/services/audio/audioService';
import { UpdateService } from '@/services/update/updateService';
import { Colors, Radii, Shadows, Spacing, Typography } from '@/theme';
import { GraphicsQuality, TargetFps } from '@/types';
import { getDeviceDisplayProfile, measureDisplayHz } from '@/utils/deviceCapabilities';

const PRIVACY_POLICY_URL =
  'https://docs.google.com/document/d/1f_m43-LhIM6zu3IMOcqbT63b6J0jFZRKtr1-Qd0SAx4/edit?usp=sharing';

const GRAPHICS_OPTIONS: Array<{ id: GraphicsQuality; label: string; sub: string }> = [
  { id: 'hd', label: 'HD', sub: '720p' },
  { id: 'full_hd', label: 'Full HD', sub: '1080p' },
  { id: 'ultra_hd', label: 'Ultra HD', sub: '4K Max' },
];

interface SettingToggleRowProps {
  icon: keyof typeof Ionicons.glyphMap;
  iconColor: string;
  label: string;
  description: string;
  value: boolean;
  onValueChange: (val: boolean) => void;
}

const SettingToggleRow: React.FC<SettingToggleRowProps> = ({
  icon,
  iconColor,
  label,
  description,
  value,
  onValueChange,
}) => (
  <View style={styles.row}>
    <View style={[styles.rowIcon, { backgroundColor: `${iconColor}26` }]}>
      <Ionicons name={icon} size={20} color={iconColor} />
    </View>
    <View style={styles.rowText}>
      <Text style={[Typography.cardTitle, styles.rowTitle]}>{label}</Text>
      <Text style={styles.rowDesc}>{description}</Text>
    </View>
    <Switch
      value={value}
      onValueChange={(next) => {
        AudioService.playEffect('tap');
        onValueChange(next);
      }}
      trackColor={{ false: 'rgba(255,255,255,0.2)', true: Colors.mint }}
      thumbColor={Colors.cardLight}
    />
  </View>
);

export const SettingsScreen: React.FC = () => {
  const scrollRef = useSmoothScrollToTop();
  const { settings, updateSettings, resetAllData } = useBlinzo();
  const [measuredHz, setMeasuredHz] = useState<number | undefined>(undefined);
  const [checkingUpdate, setCheckingUpdate] = useState(false);

  const handleOpenPrivacyPolicy = async () => {
    AudioService.playEffect('tap');
    try {
      await Linking.openURL(PRIVACY_POLICY_URL);
    } catch {
      Alert.alert(
        'Unable to Open Link',
        'Please visit our Privacy Policy in your browser.',
        [{ text: 'OK' }]
      );
    }
  };

  const handleCheckUpdates = async () => {
    if (checkingUpdate) return;
    AudioService.playEffect('tap');
    setCheckingUpdate(true);
    try {
      const info = await UpdateService.checkForUpdate({ ignoreDismissed: true });
      if (info.available) {
        Alert.alert(
          'Update Available!',
          info.releaseNotes ??
            `A new version (v${info.latestVersion}) of Blinzo is available on Google Play.`,
          [
            { text: 'Later', style: 'cancel' },
            {
              text: 'Update Now',
              onPress: () => {
                void UpdateService.startUpdate(info);
              },
            },
          ]
        );
      } else {
        Alert.alert(
          'Up to Date',
          `You're on the latest version (v${info.currentVersion}).`,
          [{ text: 'OK' }]
        );
      }
    } finally {
      setCheckingUpdate(false);
    }
  };

  useEffect(() => {
    return measureDisplayHz((hz) => setMeasuredHz(hz));
  }, []);

  const profile = getDeviceDisplayProfile(measuredHz);
  const activeGraphics =
    GRAPHICS_OPTIONS.find((g) => g.id === settings.graphicsQuality) ?? GRAPHICS_OPTIONS[1];
  const activeFps: TargetFps = profile.availableFps.includes(settings.targetFps)
    ? settings.targetFps
    : profile.maxFps;

  const confirmReset = () => {
    Alert.alert(
      'Reset Local Progress?',
      'This will clear your saved high scores, coins, unlocked cosmetics, and daily challenges.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Reset',
          style: 'destructive',
          onPress: () => {
            resetAllData();
          },
        },
      ]
    );
  };

  return (
    <UniverseBackground>
      <AnimatedScreen>
        <SafeAreaView style={styles.safeArea} edges={['top']}>
        <BlinzoHeader title="Settings" subtitle="Audio, Controls & Privacy" />

        <ScrollView
          ref={scrollRef}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.scrollContent}
        >
          {/* Audio & Haptics */}
          <Text style={[Typography.sectionTitle, styles.sectionTitle]}>Audio & Feel</Text>
          <View style={[styles.card, Shadows.card]}>
            <SettingToggleRow
              icon="volume-high"
              iconColor={Colors.cyanLight}
              label="Sound Effects"
              description="Arcade clicks, pops, and victory chimes"
              value={settings.soundEnabled}
              onValueChange={(soundEnabled) => updateSettings({ soundEnabled })}
            />
            <View style={styles.divider} />
            <SettingToggleRow
              icon="musical-notes"
              iconColor={Colors.pinkLight}
              label="Background Music"
              description="Playful upbeat soundtrack while playing"
              value={settings.musicEnabled}
              onValueChange={(musicEnabled) => updateSettings({ musicEnabled })}
            />
            <View style={styles.divider} />
            <SettingToggleRow
              icon="phone-portrait"
              iconColor={Colors.yellow}
              label="Haptic Feedback"
              description="Tactile vibration on taps and combos"
              value={settings.hapticsEnabled}
              onValueChange={(hapticsEnabled) => updateSettings({ hapticsEnabled })}
            />
          </View>

          {/* Graphics & FPS */}
          <Text style={[Typography.sectionTitle, styles.sectionTitle]}>Graphics & FPS</Text>
          <View style={[styles.card, Shadows.card]}>
            <View style={styles.deviceBanner}>
              <Ionicons name="hardware-chip" size={18} color={Colors.electricBlue} />
              <View style={styles.deviceBannerText}>
                <Text style={styles.deviceTier}>{profile.deviceTierLabel}</Text>
                <Text style={styles.deviceSpecs}>
                  {profile.physicalWidth}×{profile.physicalHeight} • {profile.pixelRatio}x DPR • Up
                  to {profile.maxFps} FPS
                </Text>
              </View>
            </View>

            <View style={styles.divider} />

            <Text style={styles.selectorLabel}>
              GRAPHICS QUALITY — <Text style={styles.selectorActiveVal}>{activeGraphics.label} ({activeGraphics.sub})</Text>
            </Text>
            <View style={styles.pillRow}>
              {GRAPHICS_OPTIONS.map((opt) => {
                const selected = activeGraphics.id === opt.id;
                return (
                  <Pressable
                    key={opt.id}
                    onPress={() => {
                      AudioService.playEffect('tap');
                      updateSettings({ graphicsQuality: opt.id });
                    }}
                    style={[styles.pillBtn, selected && styles.pillActive]}
                  >
                    <Text style={[styles.pillTitle, selected && styles.pillTitleActive]}>
                      {opt.label}
                    </Text>
                    <Text style={[styles.pillSub, selected && styles.pillSubActive]}>
                      {opt.sub}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={styles.divider} />

            <Text style={styles.selectorLabel}>
              FRAME RATE — <Text style={styles.selectorActiveVal}>{activeFps} FPS</Text>
            </Text>
            <View style={styles.pillRow}>
              {profile.availableFps.map((fps) => {
                const selected = activeFps === fps;
                return (
                  <Pressable
                    key={fps}
                    onPress={() => {
                      AudioService.playEffect('tap');
                      updateSettings({ targetFps: fps });
                    }}
                    style={[styles.pillBtn, selected && styles.pillActiveMint]}
                  >
                    <Text style={[styles.pillTitle, selected && styles.pillTitleActive]}>
                      {fps} FPS
                    </Text>
                    <Text style={[styles.pillSub, selected && styles.pillSubActive]}>
                      {fps === 120 ? 'Ultra Smooth' : fps === 90 ? 'Smooth' : 'Standard'}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {/* Privacy & Offline */}
          <Text style={[Typography.sectionTitle, styles.sectionTitle]}>Privacy & App Info</Text>
          <View style={[styles.card, Shadows.card]}>
            <View style={styles.infoBlock}>
              <Text style={[Typography.cardTitle, styles.rowTitle]}>Private & Online-Verified</Text>
              <Text style={styles.rowDesc}>
                Blinzo requires no login and no account. An active internet connection is required
                to play, while all scores, coins, and progress stay saved locally on your device.
              </Text>
            </View>
            <View style={styles.divider} />
            <View style={styles.metaRow}>
              <Text style={styles.metaLabel}>Version</Text>
              <Text style={styles.metaValue}>{UpdateService.getCurrentVersion()}</Text>
            </View>
            <View style={styles.divider} />
            <Pressable
              onPress={() => {
                void handleCheckUpdates();
              }}
              disabled={checkingUpdate}
              style={styles.updateRow}
            >
              <View style={[styles.rowIcon, { backgroundColor: '#10B98120' }]}>
                <Ionicons name="cloud-download-outline" size={20} color={Colors.mintDark} />
              </View>
              <View style={styles.rowText}>
                <Text style={[Typography.cardTitle, styles.rowTitle]}>
                  {checkingUpdate ? 'Checking Play Store...' : 'Check for Updates'}
                </Text>
                <Text style={styles.rowDesc}>Check if a newer version is live on Play Store</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={Colors.textMuted} />
            </Pressable>
            <View style={styles.divider} />
            <Pressable
              onPress={() => {
                void handleOpenPrivacyPolicy();
              }}
              style={styles.updateRow}
            >
              <View style={[styles.rowIcon, { backgroundColor: '#2563EB20' }]}>
                <Ionicons name="shield-checkmark-outline" size={20} color={Colors.electricBlue} />
              </View>
              <View style={styles.rowText}>
                <Text style={[Typography.cardTitle, styles.rowTitle]}>Privacy Policy</Text>
                <Text style={styles.rowDesc}>Read how Blinzo handles data & privacy</Text>
              </View>
              <Ionicons name="open-outline" size={18} color={Colors.textMuted} />
            </Pressable>
          </View>

          <View style={styles.resetWrap}>
            <BouncyButton
              label="Reset Local Save Data"
              colors={[Colors.coral, Colors.orange]}
              lipColor="#B91C1C"
              onPress={confirmReset}
            />
          </View>
        </ScrollView>
        </SafeAreaView>
      </AnimatedScreen>
    </UniverseBackground>
  );
};

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  scrollContent: {
    paddingHorizontal: Spacing.lg,
    paddingBottom: 110,
  },
  sectionTitle: {
    color: Colors.textPrimary,
    marginBottom: Spacing.sm,
    marginTop: Spacing.sm,
  },
  card: {
    backgroundColor: Colors.surface,
    borderRadius: Radii.lg,
    padding: Spacing.lg,
    borderWidth: 1.5,
    borderColor: Colors.borderSubtle,
    marginBottom: Spacing.lg,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: Spacing.xs,
  },
  updateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: Spacing.xs,
  },
  rowIcon: {
    width: 40,
    height: 40,
    borderRadius: Radii.md,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: Spacing.md,
  },
  rowText: {
    flex: 1,
    paddingRight: Spacing.sm,
  },
  rowTitle: {
    color: Colors.textPrimary,
    fontSize: 15,
  },
  rowDesc: {
    ...Typography.caption,
    color: Colors.textSecondary,
    marginTop: 2,
    lineHeight: 17,
  },
  divider: {
    height: 1,
    backgroundColor: Colors.borderSubtle,
    marginVertical: Spacing.md,
  },
  infoBlock: {
    marginBottom: Spacing.xs,
  },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: Spacing.xs,
  },
  metaLabel: {
    ...Typography.caption,
    color: Colors.textMuted,
  },
  metaValue: {
    ...Typography.caption,
    color: Colors.electricBlue,
  },
  resetWrap: {
    marginTop: Spacing.sm,
    alignItems: 'center',
  },
  deviceBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    backgroundColor: '#EFF6FF',
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderRadius: Radii.md,
  },
  deviceBannerText: {
    flex: 1,
  },
  deviceTier: {
    ...Typography.badge,
    color: Colors.electricBlue,
    fontSize: 12,
  },
  deviceSpecs: {
    ...Typography.caption,
    color: Colors.textSecondary,
    fontSize: 11,
    marginTop: 2,
  },
  selectorLabel: {
    ...Typography.badge,
    color: Colors.textSecondary,
    fontSize: 11,
    marginBottom: Spacing.sm,
  },
  selectorActiveVal: {
    color: Colors.electricBlue,
  },
  pillRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  pillBtn: {
    flex: 1,
    backgroundColor: '#F1F5F9',
    borderRadius: Radii.md,
    paddingVertical: 10,
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: Colors.borderSubtle,
  },
  pillActive: {
    backgroundColor: Colors.electricBlue,
    borderColor: Colors.electricBlue,
  },
  pillActiveMint: {
    backgroundColor: Colors.mintDark,
    borderColor: Colors.mintDark,
  },
  pillTitle: {
    ...Typography.badge,
    color: Colors.textPrimary,
    fontSize: 12,
  },
  pillTitleActive: {
    color: '#FFFFFF',
  },
  pillSub: {
    ...Typography.caption,
    color: Colors.textMuted,
    fontSize: 10,
    marginTop: 2,
  },
  pillSubActive: {
    color: 'rgba(255,255,255,0.88)',
  },
});
