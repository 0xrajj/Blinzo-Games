import React, { useEffect, useState } from 'react';
import { StyleSheet } from 'react-native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { BlinzoSplash, InAppUpdatePrompt, OfflineGate } from '@/components';
import { GameLaunchModal } from '@/components/GameLaunchModal';
import { GameErrorBoundary } from '@/components/GameErrorBoundary';
import { BlinzoProvider, useBlinzo } from '@/context/BlinzoContext';
import { AudioService } from '@/services/audio/audioService';
import { Colors, DarkColors } from '@/theme';

const AppNavigatorWithSplash: React.FC = () => {
  const { isReady, isDark } = useBlinzo();
  const bg = isDark ? DarkColors.background : Colors.background;
  const [minDelayDone, setMinDelayDone] = useState(false);
  const [splashMounted, setSplashMounted] = useState(true);

  useEffect(() => {
    AudioService.preloadCommon();
    const t = setTimeout(() => setMinDelayDone(true), 2000);
    return () => clearTimeout(t);
  }, []);

  const showSplash = !isReady || !minDelayDone;

  useEffect(() => {
    if (!showSplash) {
      const unmountTimer = setTimeout(() => setSplashMounted(false), 190);
      return () => clearTimeout(unmountTimer);
    }
  }, [showSplash]);

  return (
    <>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: bg },
          animation: 'slide_from_right',
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen
          name="game/[id]"
          options={{
            headerShown: false,
            animation: 'fade',
            animationDuration: 100,
          }}
        />
      </Stack>
      <GameLaunchModal />
      <OfflineGate />
      <InAppUpdatePrompt />
      {splashMounted ? <BlinzoSplash visible={showSplash} /> : null}
    </>
  );
};

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={styles.root}>
      <SafeAreaProvider>
        <BlinzoProvider>
          <GameErrorBoundary title="Blinzo Recovered">
            <AppNavigatorWithSplash />
          </GameErrorBoundary>
        </BlinzoProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: Colors.background,
  },
});
