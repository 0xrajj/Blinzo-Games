import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { UpdateInfo, UpdateService } from '@/services/update/updateService';
import { Colors, Gradients, Radii, Shadows, Spacing, Typography } from '@/theme';
import { BouncyButton } from './BouncyButton';

const CHECK_COOLDOWN_MS = 30 * 60 * 1000;

export const InAppUpdatePrompt: React.FC = () => {
  const [updateInfo, setUpdateInfo] = useState<UpdateInfo | null>(null);
  const [visible, setVisible] = useState(false);
  const lastCheckRef = useRef(0);

  const runCheck = useCallback(async (force = false) => {
    const now = Date.now();
    if (!force && now - lastCheckRef.current < CHECK_COOLDOWN_MS) return;
    lastCheckRef.current = now;

    const info = await UpdateService.checkForUpdate();
    if (info.available) {
      setUpdateInfo(info);
      setVisible(true);
    }
  }, []);

  useEffect(() => {
    // Delay slightly so splash screen clears cleanly before any update prompt appears
    const initialTimer = setTimeout(() => {
      void runCheck(true);
    }, 2600);

    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        void runCheck(false);
      }
    });

    return () => {
      clearTimeout(initialTimer);
      sub.remove();
    };
  }, [runCheck]);

  const handleUpdateNow = async () => {
    if (!updateInfo) return;
    if (!updateInfo.forceUpdate) {
      setVisible(false);
    }
    await UpdateService.startUpdate(updateInfo);
  };

  const handleLater = async () => {
    if (!updateInfo || updateInfo.forceUpdate) return;
    setVisible(false);
    await UpdateService.dismissVersion(updateInfo.latestVersion);
  };

  if (!visible || !updateInfo) return null;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={handleLater}
    >
      <View style={styles.backdrop}>
        <View style={[styles.card, Shadows.floating]}>
          <LinearGradient colors={Gradients.blueButton} style={styles.iconBadge}>
            <Ionicons name="rocket" size={32} color="#FFFFFF" />
          </LinearGradient>

          <Text style={[Typography.cardTitle, styles.title]}>Update Available!</Text>

          <View style={styles.versionPill}>
            <Text style={styles.versionText}>
              v{updateInfo.currentVersion} → v{updateInfo.latestVersion}
            </Text>
          </View>

          <Text style={styles.description}>
            {updateInfo.releaseNotes ??
              'A newer version of Blinzo is live on the Play Store with improved graphics and bug fixes.'}
          </Text>

          <View style={styles.actions}>
            <BouncyButton
              label="Update on Play Store"
              colors={Gradients.mintButton}
              lipColor={Colors.mintDark}
              onPress={() => {
                void handleUpdateNow();
              }}
            />
            {!updateInfo.forceUpdate ? (
              <Pressable onPress={() => void handleLater()} style={styles.laterBtn}>
                <Text style={styles.laterText}>Maybe Later</Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.xl,
  },
  card: {
    width: '100%',
    maxWidth: 340,
    backgroundColor: Colors.surface,
    borderRadius: Radii.xl,
    borderWidth: 2,
    borderColor: Colors.borderSubtle,
    padding: Spacing.xl,
    alignItems: 'center',
  },
  iconBadge: {
    width: 66,
    height: 66,
    borderRadius: 33,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.md,
  },
  title: {
    fontSize: 21,
    color: Colors.textPrimary,
    textAlign: 'center',
  },
  versionPill: {
    marginTop: 8,
    marginBottom: Spacing.md,
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: Radii.pill,
  },
  versionText: {
    ...Typography.badge,
    fontSize: 11,
    color: Colors.electricBlue,
  },
  description: {
    ...Typography.caption,
    fontSize: 13,
    lineHeight: 19,
    color: Colors.textSecondary,
    textAlign: 'center',
    marginBottom: Spacing.lg,
  },
  actions: {
    width: '100%',
    gap: 10,
  },
  laterBtn: {
    alignItems: 'center',
    paddingVertical: 8,
  },
  laterText: {
    ...Typography.badge,
    fontSize: 13,
    color: Colors.textMuted,
  },
});
