import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors, Radii, Spacing, Typography } from '@/theme';

interface GameErrorBoundaryProps {
  children: React.ReactNode;
  resetKey?: string;
  onExit?: () => void;
  title?: string;
}

interface GameErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

/**
 * Prevents any single mini-game or rendering exception from crashing the entire Blinzo app.
 * Automatically resets when `resetKey` changes (e.g., launching a different game).
 */
export class GameErrorBoundary extends React.Component<
  GameErrorBoundaryProps,
  GameErrorBoundaryState
> {
  constructor(props: GameErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): GameErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'Unexpected rendering error occurred.',
    };
  }

  componentDidUpdate(prevProps: GameErrorBoundaryProps) {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, errorMessage: '' });
    }
  }

  componentDidCatch(error: Error) {
    if (__DEV__) {
      console.warn('[GameErrorBoundary] Caught error:', error);
    }
  }

  private handleRetry = () => {
    this.setState({ hasError: false, errorMessage: '' });
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <View style={styles.root}>
        <View style={styles.card}>
          <View style={styles.iconWrap}>
            <Ionicons name="alert-circle" size={40} color="#EF4444" />
          </View>
          <Text style={styles.title}>{this.props.title ?? 'Game Interrupted'}</Text>
          <Text style={styles.subtitle}>
            This game hit an unexpected issue, so we safely paused it to keep Blinzo running.
          </Text>
          {__DEV__ && this.state.errorMessage ? (
            <Text style={styles.debugText} numberOfLines={3}>
              {this.state.errorMessage}
            </Text>
          ) : null}
          <View style={styles.actions}>
            <Pressable style={styles.primaryBtn} onPress={this.handleRetry}>
              <Ionicons name="refresh" size={18} color="#FFFFFF" />
              <Text style={styles.primaryText}>Try Again</Text>
            </Pressable>
            {this.props.onExit ? (
              <Pressable style={styles.secondaryBtn} onPress={this.props.onExit}>
                <Text style={styles.secondaryText}>Back to Games</Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      </View>
    );
  }
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#0B1220',
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.xl,
  },
  card: {
    width: '100%',
    maxWidth: 340,
    backgroundColor: '#1E293B',
    borderRadius: Radii.xl,
    padding: Spacing.xl,
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: 'rgba(148, 163, 184, 0.25)',
  },
  iconWrap: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: 'rgba(239, 68, 68, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.md,
  },
  title: {
    ...Typography.h3,
    color: '#FFFFFF',
    textAlign: 'center',
  },
  subtitle: {
    ...Typography.body,
    color: '#CBD5E1',
    textAlign: 'center',
    marginTop: Spacing.xs,
    lineHeight: 20,
  },
  debugText: {
    ...Typography.caption,
    color: '#FCA5A5',
    marginTop: Spacing.sm,
    textAlign: 'center',
  },
  actions: {
    width: '100%',
    gap: Spacing.sm,
    marginTop: Spacing.lg,
  },
  primaryBtn: {
    height: 46,
    borderRadius: Radii.pill,
    backgroundColor: Colors.electricBlue,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  primaryText: {
    ...Typography.badge,
    color: '#FFFFFF',
    fontSize: 13,
  },
  secondaryBtn: {
    height: 42,
    borderRadius: Radii.pill,
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.4)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryText: {
    ...Typography.badge,
    color: '#E2E8F0',
    fontSize: 12,
  },
});
