import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'
import { defineConfig, globalIgnores } from 'eslint/config'

import { architectureImportRule } from './scripts/architecture-policy.mjs'
import { noCommentsRule } from './scripts/comment-policy.mjs'

export default defineConfig([
  globalIgnores(['dist', 'output/**', '**/.build/**', '.worktree/**', '.scratch/**', '.gitnexus/**', 'scripts/__tests__/fixtures/**', 'public/**']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [js.configs.recommended, tseslint.configs.recommended],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
    },
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      'no-empty': ['error', { allowEmptyCatch: true }],
    },
  },
  {
    files: ['client/**/*.{ts,tsx}', 'replay-viewer/**/*.{ts,tsx}'],
    extends: [reactHooks.configs.flat.recommended, reactRefresh.configs.vite],
    rules: {
      'react-hooks/exhaustive-deps': 'error',
      'react-refresh/only-export-components': 'error',
      'react-hooks/incompatible-library': 'error',
      'react-hooks/unsupported-syntax': 'error',
    },
  },
  {
    files: ['**/*.{ts,tsx,js,jsx,mjs,cjs,mts,cts}'],
    plugins: {
      architecture: { rules: { imports: architectureImportRule } },
      comments: { rules: { 'no-comments': noCommentsRule } },
    },
    rules: { 'architecture/imports': 'error', 'comments/no-comments': 'error' },
  },
  {
    files: ['client/**/*.{ts,tsx}'],
    ignores: ['client/**/__tests__/**'],
    rules: {
      'no-restricted-syntax': ['error', {
        selector: "Literal[value='minor-improvement']",
        message: "Use 'improvement' action id with params.types instead.",
      }, {
        selector: "Literal[value='improvement-any']",
        message: "Use 'improvement' action id with params.types instead.",
      }],
    },
  },
])
