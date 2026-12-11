import { describe, expect, it } from 'vitest'
import path from 'node:path'
import { ESLint } from 'eslint'

const eslint = new ESLint()
const WRITES = [
  'state.pendingUndoBoundary = true',
  "state['pendingUndoBoundary'] = false",
  'Object.assign(state, { pendingUndoBoundary: true })',
]
const OUTSIDE_SESSION = [
  'shared/cards/A/A003_PaperKnife.ts',
  'shared/actions/effects/internal/moor-solo-preparation.ts',
  'shared/engine/engine.ts',
  'server/game/authoritative-session.ts',
  'client/app/BoundaryProbe.ts',
]
const ALLOWED = [
  'shared/session/session-core.ts',
  'server/__tests__/pending-undo-boundary.test.ts',
  'shared/cards/__tests__/probe.test.ts',
]

async function undoBoundaryErrors(file: string, statement: string) {
  const source = `export const probe = (state: { pendingUndoBoundary?: boolean }) => { ${statement} }\n`
  const [result] = await eslint.lintText(source, { filePath: path.join(process.cwd(), file) })
  return result!.messages.filter(message => message.severity === 2 && message.message.includes('pendingUndoBoundary'))
}

const cases = (files: string[]) => files.flatMap(file => WRITES.map(statement => ({ file, statement })))

describe('undo boundary flag ownership', () => {
  it.each(cases(OUTSIDE_SESSION))('rejects $statement in $file', async ({ file, statement }) => {
    expect((await undoBoundaryErrors(file, statement)).map(error => error.ruleId)).toEqual(['no-restricted-syntax'])
  })

  it.each(cases(ALLOWED))('allows $statement in $file', async ({ file, statement }) => {
    expect(await undoBoundaryErrors(file, statement)).toEqual([])
  })

  it.each(OUTSIDE_SESSION)('allows reading the flag in %s', async (file) => {
    expect(await undoBoundaryErrors(file, 'return state.pendingUndoBoundary === true')).toEqual([])
  })
})
