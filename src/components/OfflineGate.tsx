import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, AppState, Linking, Platform, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import * as Network from 'expo-network';
import { Ionicons } from '@expo/vector-icons';
import { Colors, Gradients, Radii, Shadows, Spacing, Typography } from '@/theme';
import { BouncyButton } from './BouncyButton';

function evaluateNetworkState(state: Network.NetworkState): boolean {
  if (Platform.OS === 'web' && typeof navigator !== 'undefined') {
    if (!navigator.onLine) return false;
  }
  return Boolean(state.isConnected) && state.isInternetReachable !== false;
}

export const OfflineGate: React.FC = () => {
  const [checkedOnce, setCheckedOnce] = useState(false);
  const [isOnline, setIsOnline] = useState(true);
  const [checking, setChecking] = useState(false);

  const checkConnection = useCallback(async () => {
    setChecking(true);
    try {
      const state = await Network.getNetworkStateAsync();
      let online = evaluateNetworkState(state);

      // If connected to a network but reachability is unknown (null), probe a lightweight 204 endpoint
      if (state.isConnected && state.isInternetReachable === null && Platform.OS !== 'web') {
        try {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 3000);
          const res = await fetch('https://clients3.google.com/generate_204', {
            method: 'HEAD',
            signal: controller.signal,
          });
          clearTimeout(timer);
          online = res.ok || res.status === 204;
        } catch {
          online = false;
        }
      }

      setIsOnline(online);
    } catch {
      if (Platform.OS === 'web' && typeof navigator !== 'undefined') {
        setIsOnline(navigator.onLine);
      } else {
        setIsOnline(false);
      }
    } finally {
      setCheckedOnce(true);
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    void checkConnection();

    const netSub = Network.addNetworkStateListener((state) => {
      setIsOnline(evaluateNetworkState(state));
      setCheckedOnce(true);
    });

    const appSub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        void checkConnection();
      }
    });

    const onWebOnline = () => {
      setIsOnline(true);
      setCheckedOnce(true);
    };
    const onWebOffline = () => {
      setIsOnline(false);
      setCheckedOnce(true);
    };

    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      window.addEventListener('online', onWebOnline);
      window.addEventListener('offline', onWebOffline);
    }

    return () => {
      netSub.remove();
      appSub.remove();
      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        window.removeEventListener('online', onWebOnline);
        window.removeEventListener('offline', onWebOffline);
      }
    };
  }, [checkConnection]);

  if (!checkedOnce || isOnline) {
    return null;
  }

  return (
    <View style={styles.overlay} pointerEvents="auto">
      <LinearGradient
        colors={Gradients.universeBg}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <View style={[styles.card, Shadows.floating]}>
        <View style={styles.iconCircle}>
          <Ionicons name="wifi-outline" size={38} color={Colors.coral} />
          <View style={styles.slashBadge}>
            <Ionicons name="close" size={16} color={Colors.cardLight} />
          </View>
        </View>

        <Text style={styles.title}>Internet Required</Text>
        <Text style={styles.message}>
          Please turn on the internet or turn on the mobile data to play Blinzo.
        </Text>

        <View style={styles.actions}>
          <BouncyButton
            label={checking ? 'Checking...' : 'Check Connection'}
            onPress={() => void checkConnection()}
            colors={['#0EA5E9', '#06B6D4']}
            lipColor="#0369A1"
            size="lg"
            disabled={checking}
            icon={
              checking ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Ionicons name="refresh" size={18} color="#FFFFFF" />
              )
            }
          />

          {Platform.OS !== 'web' ? (
            <BouncyButton
              label="Open Settings"
              onPress={() => void Linking.openSettings()}
              colors={['#F59E0B', '#D97706']}
              lipColor="#B45309"
              size="md"
              icon={<Ionicons name="settings-outline" size={17} color="#FFFFFF" />}
            />
          ) : null}
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 90,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.lg,
  },
  card: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: Colors.cardLight,
    borderRadius: Radii.xl,
    padding: Spacing.xl,
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: Colors.borderSubtle,
  },
  iconCircle: {
    width: 78,
    height: 78,
    borderRadius: 39,
    backgroundColor: '#FFF1F2',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.md,
    borderWidth: 2,
    borderColor: '#FECDD3',
  },
  slashBadge: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: Colors.coral,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: Colors.cardLight,
  },
  title: {
    ...Typography.sectionTitle,
    fontSize: 22,
    color: Colors.textPrimary,
    marginBottom: Spacing.xs,
    textAlign: 'center',
  },
  message: {
    ...Typography.body,
    color: Colors.textSecondary,
    textAlign: 'center',
    lineHeight: 22,
    marginBottom: Spacing.lg,
  },
  actions: {
    width: '100%',
    gap: Spacing.sm,
  },
});
