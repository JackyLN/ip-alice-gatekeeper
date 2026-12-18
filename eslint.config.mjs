import js from '@eslint/js'
import next from '@next/eslint-plugin-next'
import ts from 'typescript-eslint'

export default [
  {
    ignores: [
      '**/dist/**',
      '**/.next/**',
      '**/generated/**',
      '**/next-env.d.ts',
      'evaluation/datasets/**',
      'test-results/**',
      'playwright-report/**',
    ],
  },
  js.configs.recommended,
  ...ts.configs.recommended,
  {
    files: ['apps/web/**/*.{ts,tsx}'],
    plugins: next.configs['core-web-vitals'].plugins,
    rules: {
      ...next.configs['core-web-vitals'].rules,
      '@next/next/no-html-link-for-pages': 'off',
    },
    settings: { next: { rootDir: 'apps/web' } },
  },
]
