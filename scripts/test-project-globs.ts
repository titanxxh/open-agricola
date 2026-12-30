import { defaultExclude } from 'vitest/config'

const BASE_DEFAULT_EXCLUDE = defaultExclude.filter(pattern =>
  pattern !== '**/.worktree/**' && pattern !== '.worktree/**')
const isInsideWorktree = process.cwd().split(/[\\/]/).includes('.worktree')

export const SLOW_INCLUDE = [
  'server/__tests__/[A-H][0-9]*_*-session.test.ts',
  'server/__tests__/M[0-9]*_*-session.test.ts',
  'server/__tests__/W[0-9]*_*-session.test.ts',
]
export const BASE_EXCLUDE = isInsideWorktree
  ? BASE_DEFAULT_EXCLUDE
  : [...BASE_DEFAULT_EXCLUDE, '.worktree/**']
export const FAST_EXCLUDE = [...BASE_EXCLUDE, ...SLOW_INCLUDE]

export const FAST_SHARED_INCLUDE = [
  'shared/**/*.test.ts',
  'shared/**/*.test.tsx',
]

export const FAST_SHARED_EXCLUDE = [
  ...FAST_EXCLUDE,
  'shared/cards/**',
  'shared/actions/effects/**',
  'shared/session/**',
  'shared/domain/__tests__/scoring*.test.ts',
  'shared/actions/helpers/__tests__/placement-availability.test.ts',
  'shared/actions/__tests__/animal-zones-card-hook.test.ts',
]

export const FAST_CARDS_INCLUDE = [
  'shared/cards/**/*.test.ts',
  'shared/cards/**/*.test.tsx',
]

export const FAST_CARD_RUNTIME_INCLUDE = [
  'shared/actions/effects/**/*.test.ts',
  'shared/session/**/*.test.ts',
  'shared/domain/__tests__/scoring*.test.ts',
  'shared/actions/helpers/__tests__/placement-availability.test.ts',
  'shared/actions/__tests__/animal-zones-card-hook.test.ts',
]

export const FAST_CLIENT_INCLUDE = [
  'client/**/*.test.ts',
  'client/**/*.test.tsx',
]

export const FAST_SERVER_INCLUDE = [
  'server/__tests__/*.test.ts',
  'server/game/**/__tests__/*.test.ts',
  'server/connection/**/__tests__/*.test.ts',
  'server/oauth/**/__tests__/*.test.ts',
  'server/workshop-pr/__tests__/*.test.ts',
]

export const FAST_SCRIPTS_INCLUDE = ['scripts/**/__tests__/*.test.ts']
export const SLOW_SCRIPTS_INCLUDE = [
  'scripts/__tests__/backup-storage.test.ts',
  'scripts/__tests__/storage-archive.test.ts',
]

export const TOOLING_INCLUDE = [
  'scripts/__tests__/backup-files.test.ts',
  'scripts/__tests__/container-images-archive.test.ts',
  'scripts/__tests__/container-images.test.ts',
  'scripts/__tests__/live-smoke.test.ts',
  'scripts/__tests__/operations-deployment.test.ts',
  'scripts/__tests__/owner-sync-capture.test.ts',
  'scripts/__tests__/prerelease-browser-policy.test.ts',
  'scripts/__tests__/release-session-cleanup.test.ts',
  'scripts/__tests__/release-smoke.test.ts',
  'scripts/__tests__/browser-extended-matrix.test.ts',
  'scripts/__tests__/candidate-verification-*.test.ts',
  'scripts/__tests__/catalog-chromium-balance.test.ts',
  'scripts/__tests__/isolated-browser.test.ts',
  'scripts/__tests__/owner-local-image-cache.test.ts',
  'scripts/__tests__/owner-local-run.test.ts',
  'scripts/__tests__/routine-verification-*.test.ts',
  'scripts/__tests__/scoped-verification-*.test.ts',
  'scripts/__tests__/scoped-verification.test.ts',
  'scripts/__tests__/test-consumers.test.ts',
  'scripts/__tests__/verification-plan.test.ts',
  'scripts/__tests__/verification-requirements.test.ts',
  'scripts/__tests__/verification.test.ts',
  'scripts/__tests__/verify-affected.test.ts',
  'scripts/__tests__/verify-lanes.test.ts',
  'scripts/__tests__/verify-parallel.test.ts',
  'scripts/__tests__/vitest-results.test.ts',
  'scripts/__tests__/delete-comments.test.ts',
  'scripts/__tests__/invalid-databases.test.ts',
  'scripts/__tests__/test-schemas.test.ts',
  'scripts/__tests__/local-services.test.ts',
  'scripts/__tests__/restart-local-*.test.ts',
  'scripts/__tests__/scenario-evidence.test.ts',
]
export const FAST_SCRIPTS_EXCLUDE = [...FAST_EXCLUDE, ...SLOW_SCRIPTS_INCLUDE, ...TOOLING_INCLUDE]
export const FAST_TESTS_INCLUDE = ['tests/**/*.test.ts']

export type TestProjectGlob = {
  name: string
  include: string[]
  exclude: string[]
}

export const FAST_PROJECT_GLOBS: TestProjectGlob[] = [
  {
    name: 'fast-shared',
    include: FAST_SHARED_INCLUDE,
    exclude: FAST_SHARED_EXCLUDE,
  },
  { name: 'fast-cards', include: FAST_CARDS_INCLUDE, exclude: FAST_EXCLUDE },
  {
    name: 'fast-card-runtime',
    include: FAST_CARD_RUNTIME_INCLUDE,
    exclude: FAST_EXCLUDE,
  },
  { name: 'fast-client', include: FAST_CLIENT_INCLUDE, exclude: FAST_EXCLUDE },
  { name: 'fast-server', include: FAST_SERVER_INCLUDE, exclude: FAST_EXCLUDE },
  {
    name: 'fast-scripts',
    include: FAST_SCRIPTS_INCLUDE,
    exclude: FAST_SCRIPTS_EXCLUDE,
  },
  {
    name: 'fast-tests',
    include: FAST_TESTS_INCLUDE,
    exclude: FAST_EXCLUDE,
  },
]

export const SLOW_PROJECT_GLOBS: TestProjectGlob[] = [
  { name: 'slow', include: SLOW_INCLUDE, exclude: BASE_EXCLUDE },
  { name: 'slow-scripts', include: SLOW_SCRIPTS_INCLUDE, exclude: BASE_EXCLUDE },
]

export const TOOLING_PROJECT_GLOBS: TestProjectGlob[] = [
  { name: 'tooling', include: TOOLING_INCLUDE, exclude: BASE_EXCLUDE },
]

export const TEST_PROJECT_GLOBS: TestProjectGlob[] = [...FAST_PROJECT_GLOBS, ...SLOW_PROJECT_GLOBS, ...TOOLING_PROJECT_GLOBS]
