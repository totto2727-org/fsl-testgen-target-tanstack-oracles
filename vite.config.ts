import { generateIgnorePatterns } from '@totto2727/gitignore-patterns'
import libraryPreset from '@totto2727/oxlint/preset/library'
import { defineConfig } from 'vite-plus'

const ignorePatterns = [...(await generateIgnorePatterns(import.meta.dirname)), 'examples/**', 'self-hosting/**']

export default defineConfig({
  fmt: {
    arrowParens: 'always',
    experimentalSortImports: {
      ignoreCase: true,
      newlinesBetween: true,
      order: 'asc',
    },
    experimentalSortPackageJson: true,
    ignorePatterns,
    jsxSingleQuote: true,
    printWidth: 120,
    proseWrap: 'preserve',
    semi: false,
    singleQuote: true,
  },
  lint: {
    ...libraryPreset,
    ignorePatterns,
    options: { ...libraryPreset.options, typeCheck: true },
  },
  pack: {
    clean: true,
    dts: false,
    entry: { cli: 'src/cli.ts' },
    format: ['esm'],
    outExtensions: () => ({ js: '.mjs' }),
    platform: 'node',
  },
  run: {
    tasks: {
      build: {
        cache: {
          input: [{ auto: true }, '!dist/**'],
          output: ['dist/**'],
        },
        command: 'vp pack',
      },
      check: {
        command: 'vp check',
      },
      ci: {
        command: '',
        dependsOn: ['check', 'test', 'build'],
      },
      fix: {
        command: 'vp check --fix',
      },
      'plugin-check': {
        command: 'fsl-testgen plugin-check node dist/cli.mjs',
        dependsOn: ['build'],
      },
      regenerate: {
        command: 'bash scripts/regenerate.sh',
        dependsOn: ['build'],
      },
      test: {
        command: 'vp test run',
      },
    },
  },
  test: { include: ['src/**/*.test.ts', 'self-hosting/**/*.oracle.test.ts', 'examples/**/*.oracle.test.ts'] },
})
