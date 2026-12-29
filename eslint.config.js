// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*'],
  },
  {
    rules: {
      // Relax strict React 19 Compiler / style rules that produce false positives
      // for Reanimated SharedValues and requestAnimationFrame game-loop refs.
      // All real bug rules (rules-of-hooks, exhaustive-deps, no-undef, etc.) stay enabled!
      'react/display-name': 'off',
      'react-hooks/refs': 'off',
      'react-hooks/immutability': 'off',
      'react-hooks/set-state-in-effect': 'off',
    },
  },
]);
