import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { generateCardSourceFile } from '../code-gen'

const FIXTURE_WCARD = {
  id: 'fixture',
  card_id: 'CUSTOM_FixtureHarvester',
  card_type: 'minor',
  author_name: 'fixture',
  effect_code: `import { defineMinorCard } from '../card-source'

const CARD_ID = 'CUSTOM_FixtureHarvester'

export const CUSTOM_FixtureHarvester = defineMinorCard({
  meta: { id: CARD_ID, name: 'Fixture Harvester', deck: 'community', number: 0, desc: ['Each harvest, gain 1 <FOOD>. (Community deck fixture card; not a real card.)'], cost: { wood: 1 }, vp: 0 },
  impl: { effect: { id: CARD_ID, onHarvest: () => ({ type: 'leaf', actionId: 'gain', params: { food: 1 }, sourceCard: CARD_ID }) } },
})`,
  card_json: JSON.stringify({ name: 'Fixture Harvester' }),
}

const REPO_ROOT = resolve(__dirname, '../../..')

const stripSubmittedLine = (s: string) =>
  s.split('\n').filter((l) => !l.startsWith('// Submitted:')).join('\n')

describe('CUSTOM_FixtureHarvester roundtrip — generator output ↔ on-disk fixture', () => {
  it('card source file is byte-equal to generator output (modulo // Submitted: ISO line)', () => {
    const generated = generateCardSourceFile(FIXTURE_WCARD, { githubLogin: 'fixture', iso: '__SUBMITTED__' })
    const onDisk = readFileSync(
      resolve(REPO_ROOT, 'shared/cards/community/CUSTOM_FixtureHarvester.ts'),
      'utf-8',
    )
    expect(stripSubmittedLine(generated)).toBe(stripSubmittedLine(onDisk))
  })

  it('drops comments from the submitted source, which lint bans in the repository', () => {
    const commented = { ...FIXTURE_WCARD, effect_code: `// A note.\n${FIXTURE_WCARD.effect_code.replace('vp: 0 },', 'vp: 0 /* points */ },')}` }
    const ctx = { githubLogin: 'fixture', iso: '__SUBMITTED__' }
    expect(generateCardSourceFile(commented, ctx)).toBe(generateCardSourceFile(FIXTURE_WCARD, ctx))
  })
})
