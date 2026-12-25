import React, { useEffect } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useBlinzo } from '@/context/BlinzoContext';
import { AudioService } from '@/services/audio/audioService';
import { Colors, DarkColors, Radii, Shadows, Typography } from '@/theme';

type TabIconName = keyof typeof Ionicons.glyphMap;

const TAB_CONFIG: Record<string, { label: string; icon: TabIconName; activeIcon: TabIconName; color: string }> = {
  index: {
    label: 'Home',
    icon: 'home-outline',
    activeIcon: 'home',
    color: Colors.electricBlue,
  },
  games: {
    label: 'Games',
    icon: 'game-controller-outline',
    activeIcon: 'game-controller',
    color: Colors.orange,
  },
  challenges: {
    label: 'Quests',
    icon: 'flame-outline',
    activeIcon: 'flame',
    color: Colors.coral,
  },
  rewards: {
    label: 'Rewards',
    icon: 'trophy-outline',
    activeIcon: 'trophy',
    color: Colors.yellowDark,
  },
  settings: {
    label: 'Settings',
    icon: 'settings-outline',
    activeIcon: 'settings',
    color: Colors.mintDark,
  },
};

interface TabItemButtonProps {
  routeName: string;
  isFocused: boolean;
  onPress: () => void;
}

const TabItemButton: React.FC<TabItemButtonProps> = React.memo(({ routeName, isFocused, onPress }) => {
  const cfg = TAB_CONFIG[routeName] ?? TAB_CONFIG.index;
  const scale = useSharedValue(isFocused ? 1.1 : 1);

  useEffect(() => {
    scale.value = withSpring(isFocused ? 1.12 : 1, { damping: 16, stiffness: 420, mass: 0.6 });
  }, [isFocused, scale]);

  const iconAnimStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  return (
    <Pressable onPress={onPress} hitSlop={6} style={styles.tabBtn} accessibilityRole="button">
      <Animated.View
        style={[
          styles.iconPill,
          isFocused ? { backgroundColor: `${cfg.color}26` } : null,
          iconAnimStyle,
        ]}
      >
        <Ionicons
          name={isFocused ? cfg.activeIcon : cfg.icon}
          size={21}
          color={isFocused ? cfg.color : Colors.textMuted}
        />
      </Animated.View>
      <Text
        style={[
          styles.tabLabel,
          { color: isFocused ? cfg.color : Colors.textMuted },
        ]}
        numberOfLines={1}
      >
        {cfg.label}
      </Text>
    </Pressable>
  );
});

interface BlinzoTabBarProps {
  state: {
    index: number;
    routes: Array<{ key: string; name: string }>;
  };
  emitter: {
    emit: (options: { type: 'tabPress'; target: string; canPreventDefault: true }) => {
      defaultPrevented: boolean;
    };
  };
  navigateToTab: (routeKey: string) => void;
}

const BlinzoTabBar: React.FC<BlinzoTabBarProps> = ({
  state,
  emitter,
  navigateToTab,
}) => {
  const insets = useSafeAreaInsets();
  const { isDark } = useBlinzo();
  const bottomOffset = Math.max(insets.bottom, Platform.OS === 'android' ? 12 : 10);

  return (
    <View style={[styles.tabBarOuter, { bottom: bottomOffset }]}>
      <View
        style={[
          styles.tabBar,
          Shadows.floating,
          isDark && {
            backgroundColor: DarkColors.glassSurfaceStrong,
            borderColor: DarkColors.borderSubtle,
          },
        ]}
      >
        {state.routes.map((route, index) => {
          const isFocused = state.index === index;
          const onPress = () => {
            AudioService.playEffect('tap');
            const event = emitter.emit({
              type: 'tabPress',
              target: route.key,
              canPreventDefault: true,
            });
            if (!isFocused && !event.defaultPrevented) {
              navigateToTab(route.key);
            }
          };

          return (
            <TabItemButton
              key={route.key}
              routeName={route.name}
              isFocused={isFocused}
              onPress={onPress}
            />
          );
        })}
      </View>
    </View>
  );
};

export default function TabsLayout() {
  return (
    <Tabs
      tabBar={(props) => <BlinzoTabBar {...props} />}
      screenOptions={{ headerShown: false, animation: 'fade' }}
    >
      <Tabs.Screen name="index" options={{ title: 'Home' }} />
      <Tabs.Screen name="games" options={{ title: 'Games' }} />
      <Tabs.Screen name="challenges" options={{ title: 'Challenges' }} />
      <Tabs.Screen name="rewards" options={{ title: 'Rewards' }} />
      <Tabs.Screen name="settings" options={{ title: 'Settings' }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  tabBarOuter: {
    position: 'absolute',
    left: 14,
    right: 14,
  },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: 'rgba(255, 255, 255, 0.96)',
    borderRadius: Radii.xl,
    paddingVertical: 8,
    paddingHorizontal: 6,
    borderWidth: 1.5,
    borderColor: Colors.borderSubtle,
  },
  tabBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconPill: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: Radii.pill,
  },
  tabLabel: {
    ...Typography.caption,
    fontSize: 10.5,
    marginTop: 2,
  },
});
