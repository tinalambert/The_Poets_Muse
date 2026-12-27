// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*'],
  },
  {
    // Written for HTML; quotes and apostrophes are plain text in React Native.
    rules: { 'react/no-unescaped-entities': 'off' },
  },
]);
