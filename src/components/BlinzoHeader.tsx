import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Colors, DarkColors, Spacing, Typography } from '@/theme';
import { useBlinzo } from '@/context/BlinzoContext';
import { CoinBadge } from './CoinBadge';

interface BlinzoHeaderProps {
  title: string;
  subtitle?: string;
  isBrand?: boolean;
}

export const BlinzoHeader: React.FC<BlinzoHeaderProps> = ({
  title,
  subtitle,
  isBrand = false,
}) => {
  const { coins, isDark } = useBlinzo();
  const palette = isDark ? DarkColors : Colors;

  return (
    <View style={styles.container}>
      <View style={styles.titleBlock}>
        {isBrand ? (
          <View style={styles.brandRow}>
            <Text style={[styles.brandPlay, { color: palette.textPrimary }]}>Blin</Text>
            <Text style={styles.brandVerse}>zo</Text>
          </View>
        ) : (
          <Text style={[Typography.screenTitle, styles.title, { color: palette.textPrimary }]}>{title}</Text>
        )}
        {subtitle ? <Text style={[styles.subtitle, { color: palette.textSecondary }]}>{subtitle}</Text> : null}
      </View>
      <CoinBadge coins={coins} />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.sm,
    paddingBottom: Spacing.md,
  },
  titleBlock: {
    flex: 1,
    paddingRight: Spacing.sm,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
  },
  brandPlay: {
    fontSize: 28,
    fontWeight: '900',
    color: Colors.textPrimary,
    letterSpacing: -0.5,
  },
  brandVerse: {
    fontSize: 28,
    fontWeight: '900',
    color: Colors.orange,
    letterSpacing: -0.5,
  },
  title: {
    color: Colors.textPrimary,
  },
  subtitle: {
    ...Typography.caption,
    color: Colors.textSecondary,
    marginTop: 2,
  },
});
