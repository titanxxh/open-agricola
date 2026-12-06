import { defineConfig, mergeConfig } from 'vitest/config'
import viteConfig from './vite.config.ts'
import { prepareLanguagePacks } from './scripts/prepare-language-packs.ts'
import {
  BASE_EXCLUDE,
  FAST_CARD_RUNTIME_INCLUDE,
  FAST_CARDS_INCLUDE,
  FAST_CLIENT_INCLUDE,
  FAST_EXCLUDE,
  FAST_SCRIPTS_EXCLUDE,
  FAST_SCRIPTS_INCLUDE,
  FAST_SERVER_INCLUDE,
  FAST_SHARED_EXCLUDE,
  FAST_SHARED_INCLUDE,
  FAST_TESTS_INCLUDE,
  SLOW_INCLUDE,
  SLOW_SCRIPTS_INCLUDE,
  TOOLING_INCLUDE,
} from './scripts/test-project-globs.ts'

await prepareLanguagePacks()

export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      exclude: BASE_EXCLUDE,
      projects: [
        {
          extends: true,
          test: {
            name: 'fast-shared',
            include: FAST_SHARED_INCLUDE,
            exclude: FAST_SHARED_EXCLUDE,
            setupFiles: ['./tests/setup-language-packs.ts', './shared/cards/__tests__/setup-listener-purity.ts'],
            isolate: false,
          },
        },
        {
          extends: true,
          test: {
            name: 'fast-cards',
            include: FAST_CARDS_INCLUDE,
            exclude: FAST_EXCLUDE,
            setupFiles: ['./tests/setup-language-packs.ts',
              './shared/cards/__tests__/setup-register-all.ts',
              './shared/cards/__tests__/setup-listener-purity.ts',
            ],
            isolate: false,
          },
        },
        {
          extends: true,
          test: {
            name: 'fast-card-runtime',
            include: FAST_CARD_RUNTIME_INCLUDE,
            exclude: FAST_EXCLUDE,
            setupFiles: ['./tests/setup-language-packs.ts',
              './shared/cards/__tests__/setup-register-all.ts',
              './shared/cards/__tests__/setup-listener-purity.ts',
            ],
            isolate: false,
          },
        },
        {
          extends: true,
          test: {
            name: 'fast-client',
            include: FAST_CLIENT_INCLUDE,
            exclude: FAST_EXCLUDE,
            setupFiles: ['./tests/setup-language-packs.ts',
              './client/__tests__/setup.ts',
              './client/__tests__/setup-card-manifest.ts',
            ],
          },
        },
        {
          extends: true,
          test: {
            name: 'fast-server',
            include: FAST_SERVER_INCLUDE,
            exclude: FAST_EXCLUDE,
            setupFiles: ['./tests/setup-language-packs.ts',
              './shared/cards/__tests__/setup-register-all.ts',
              './shared/cards/__tests__/setup-listener-purity.ts',
              './server/__tests__/_helpers/setup-test-schema-reuse.ts',
            ],
          },
        },
        {
          extends: true,
          test: {
            name: 'fast-scripts',
            include: FAST_SCRIPTS_INCLUDE,
            exclude: FAST_SCRIPTS_EXCLUDE,
            testTimeout: 30_000,
            setupFiles: ['./tests/setup-language-packs.ts', ],
          },
        },
        {
          extends: true,
          test: {
            name: 'fast-tests',
            include: FAST_TESTS_INCLUDE,
            exclude: FAST_EXCLUDE,
            setupFiles: ['./tests/setup-language-packs.ts',
              './shared/cards/__tests__/setup-register-all.ts',
              './shared/cards/__tests__/setup-listener-purity.ts',
            ],
            isolate: false,
          },
        },
        {
          extends: true,
          test: {
            name: 'slow',
            include: SLOW_INCLUDE,
            exclude: BASE_EXCLUDE,
            setupFiles: ['./tests/setup-language-packs.ts',
              './shared/cards/__tests__/setup-register-all.ts',
              './shared/cards/__tests__/setup-listener-purity.ts',
            ],
            isolate: false,
          },
        },
        {
          extends: true,
          test: {
            name: 'slow-scripts',
            include: SLOW_SCRIPTS_INCLUDE,
            exclude: BASE_EXCLUDE,
            testTimeout: 30_000,
            setupFiles: ['./tests/setup-language-packs.ts', ],
          },
        },
        {
          extends: true,
          test: {
            name: 'tooling',
            include: TOOLING_INCLUDE,
            exclude: BASE_EXCLUDE,
            testTimeout: 30_000,
            setupFiles: ['./tests/setup-language-packs.ts', ],
          },
        },
      ],
    },
  }),
)
