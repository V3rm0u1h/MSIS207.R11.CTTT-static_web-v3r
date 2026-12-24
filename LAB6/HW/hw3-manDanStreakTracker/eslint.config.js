import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default defineConfig(
  { ignores: ['dist', 'node_modules', 'test-results', 'playwright-report', 'reports', 'fixtures', '.a11y-patches'] },
  js.configs.recommended,
  tseslint.configs.strictTypeChecked,
  {
    languageOptions: {
      globals: { ...globals.browser, ...globals.node },
      parserOptions: { projectService: { allowDefaultProject: ['eslint.config.js'] }, tsconfigRootDir: import.meta.dirname },
    },
    plugins: { 'react-hooks': reactHooks },
    rules: {
      ...reactHooks.configs.recommended.rules,
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-confusing-void-expression': ['error', { ignoreArrowShorthand: true }],
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
      'no-console': ['error', { allow: ['error', 'warn'] }],
      'no-restricted-imports': [
        'error',
        {
          paths: [
            { name: 'gridfs-stream', message: 'Forbidden by AGENTS.md: use the S3/R2 presigner.' },
            { name: 'multer-gridfs-storage', message: 'Forbidden by AGENTS.md: use the S3/R2 presigner.' },
            { name: 'form-data', message: 'Node form-data crashes in the browser: use the Web File/Blob + fetch PUT.' },
            { name: 'firebase', message: 'Firebase v8 namespace is forbidden: import from firebase/app and firebase/auth.' },
            { name: 'react-dom', importNames: ['render', 'hydrate'], message: 'Use createRoot from react-dom/client.' },
          ],
          patterns: [{ group: ['firebase/compat/*'], message: 'Firebase v8 compat SDK is forbidden.' }],
        },
      ],
    },
  },
  {
    // Mongoose's SchemaDefinition typing is a class instance type; plain literals are the documented API.
    files: ['server/models/**'],
    rules: { '@typescript-eslint/no-unsafe-class-instance-assignment': 'off' },
  },
  {
    files: ['**/*.test.{ts,tsx}', 'e2e/**', 'src/test/**', 'server/tests/**'],
    rules: {
      '@typescript-eslint/no-non-null-assertion': 'off',
      '@typescript-eslint/require-await': 'off',
      '@typescript-eslint/no-unsafe-assignment': 'off',
      '@typescript-eslint/no-unsafe-member-access': 'off',
    },
  },
);
