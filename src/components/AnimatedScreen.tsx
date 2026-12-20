import React from 'react';
import { StyleSheet, View } from 'react-native';

export const AnimatedScreen: React.FC<{ children: React.ReactNode }> = React.memo(({ children }) => {
  return <View style={styles.root}>{children}</View>;
});

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
});
