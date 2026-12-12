import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default defineConfig([
  { ignores: ['dist/'] },
  {
    files: ['src/**/*.{ts,tsx}', 'vite.config.ts'],
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    languageOptions: { globals: globals.browser },
  },
  {
    files: ['scripts/*.cjs', 'eslint.config.js'],
    ...js.configs.recommended,
    languageOptions: { globals: { ...globals.node, document: "readonly", innerWidth: "readonly" } },
  },
]);
