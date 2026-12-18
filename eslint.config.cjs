// Copyright © 2026 Qusay Khadour. All Rights Reserved.
const js = require('@eslint/js');
const tsParser = require('@typescript-eslint/parser');
const tsPlugin = require('@typescript-eslint/eslint-plugin');
const reactHooks = require('eslint-plugin-react-hooks');

module.exports = [
  { ignores: ['**/node_modules/**', '.expo/**', '.npm-cache/**', 'android/**', 'ios/**', 'dist/**', '_backup_local/**'] },
  {
    files: ['src/**/*.{ts,tsx}', 'plugins/**/*.{js,ts}', 'scripts/**/*.{js,cjs,mjs}', '*.{js,cjs}'],
    plugins: { '@typescript-eslint': tsPlugin, 'react-hooks': reactHooks },
    languageOptions: {
      parser: tsParser,
      ecmaVersion: 'latest',
      sourceType: 'module',
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
    rules: {
      ...js.configs.recommended.rules,
      // TypeScript checks names and declarations, including JSX and type names.
      'no-undef': 'off',
      'no-unused-vars': 'off',
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
      // Empty catch blocks are intentional for best-effort cleanup throughout the app.
      'no-empty': ['error', { allowEmptyCatch: true }],
    },
  },
  {
    // Frozen compatibility module: keep its established regex character classes unchanged.
    files: ['src/lib/pin-crypto.ts'],
    rules: {
      'no-misleading-character-class': 'off',
      'no-useless-escape': 'off',
    },
  },
];
