import js from '@eslint/js';
import globals from 'globals';

export default [
  {
    ignores: [
      'coverage/**',
      'dist/**',
      'gen/**',
      'app/resources/**',
      'test-results/**',
      'playwright-report/**',
    ],
  },
  js.configs.recommended,
  {
    files: ['**/*.js', '**/*.mjs'],
    languageOptions: {
      globals: { ...globals.node, SELECT: 'readonly', UPDATE: 'readonly', INSERT: 'readonly' },
    },
  },
  { files: ['app/**/*.js'], languageOptions: { globals: { ...globals.browser, sap: 'readonly' } } },
  { files: ['test/{unit,integration}/**/*.js'], languageOptions: { globals: globals.jest } },
];
