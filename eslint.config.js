// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    // Resolve the MCP SDK's .js subpaths through its Node exports.
    files: ['server/mcp*.ts'],
    settings: { 'import/resolver': { typescript: { conditionNames: ['node', 'import', 'default'] } } },
  },
  {
    ignores: ['.expo/**', 'dist/**', 'designs/**', 'android/**', 'ios/**'],
  },
]);
