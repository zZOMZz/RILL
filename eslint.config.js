import js from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['.output/**', '.wxt/**', 'dist/**', 'playwright-report/**', 'test-results/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname } },
    rules: {
      'no-undef': 'off',                                  // 交给 tsc 检查
      '@typescript-eslint/no-floating-promises': 'error', // 忘了 await
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }], // _ 开头表示有意不用的参数
    },
  },
  {
    // 测试里没有 React 代码，而 Playwright fixture 的 use() 会被误认成 React Hook
    files: ['**/*.{ts,tsx}'],
    ignores: ['tests/**'],
    plugins: { 'react-hooks': reactHooks },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
    },
  },
  {
    files: ['tests/**/*.{ts,tsx}'],
    rules: {
      '@typescript-eslint/no-explicit-any': 'off', // 测试替身允许用 any
      'no-empty-pattern': ['error', { allowObjectPatternsAsParameters: true }], // Playwright 要求 fixture 写成 ({}, use)
    },
  },
);
