import { test, type TestDetails } from '@playwright/test'

export const EXTENDED_TAG = '@extended'

export const EXTENDED_RUN = process.env.E2E_EXTENDED === '1'

export const matrixVariant = (primary: boolean): TestDetails => primary ? {} : { tag: EXTENDED_TAG }

export function sessionCovered(...sessionTests: [string, ...string[]]): void {
  test.skip(!EXTENDED_RUN, `Rule outcome proven by ${sessionTests.join(', ')}; runs with E2E_EXTENDED=1`)
}
