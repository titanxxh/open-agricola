import { describe, it, expect } from 'vitest'
import { patchCatalogGenerated, patchRegisterAll } from '../code-gen'

describe('patchRegisterAll', () => {
  const baseExisting = `// GENERATED ...
import './catalog'

import { A100_Curator } from './A/A100_Curator'
import { CUSTOM_ExistingA } from './community/CUSTOM_ExistingA'
import { CUSTOM_ExistingZ } from './community/CUSTOM_ExistingZ'

export const ALL_CARD_IMPLS: Readonly<Record<string, CardImpl>> = {
  'A100_Curator': A100_Curator.impl,
  'CUSTOM_ExistingA': CUSTOM_ExistingA.impl,
  'CUSTOM_ExistingZ': CUSTOM_ExistingZ.impl,
}

export type AllCardImpls = typeof ALL_CARD_IMPLS
`

  it('inserts new import and entry in alphabetical order within community section', () => {
    const patched = patchRegisterAll(baseExisting, {
      card_id: 'CUSTOM_ExistingM',
    })
    expect(patched).toMatch(
      /CUSTOM_ExistingA.*\n.*CUSTOM_ExistingM.*\n.*CUSTOM_ExistingZ/s,
    )
    expect(patched).toMatch(
      /'CUSTOM_ExistingA'.*\n.*'CUSTOM_ExistingM': CUSTOM_ExistingM\.impl,\n.*'CUSTOM_ExistingZ'/s,
    )
  })

  it('appends when no existing CUSTOM_ imports', () => {
    const existing = `// GENERATED ...
import './catalog'

import { A100_Curator } from './A/A100_Curator'

export const ALL_CARD_IMPLS: Readonly<Record<string, CardImpl>> = {
  'A100_Curator': A100_Curator.impl,
}

export type AllCardImpls = typeof ALL_CARD_IMPLS
`
    const patched = patchRegisterAll(existing, { card_id: 'CUSTOM_First' })
    expect(patched).toContain(
      `import { CUSTOM_First } from './community/CUSTOM_First'`,
    )
    expect(patched).toContain(`'CUSTOM_First': CUSTOM_First.impl,`)
  })

  it('inserts CUSTOM imports before later deck ids in generated global order', () => {
    const existing = `// GENERATED ...
import './catalog'

import { C099_Source } from './C/C099_Source'
import { D001_Source } from './D/D001_Source'

export const ALL_CARD_IMPLS: Readonly<Record<string, CardImpl>> = {
  'C099_Source': C099_Source.impl,
  'D001_Source': D001_Source.impl,
}

export type AllCardImpls = typeof ALL_CARD_IMPLS
`
    const patched = patchRegisterAll(existing, { card_id: 'CUSTOM_First' })
    expect(patched).toMatch(/C099_Source.*\n.*CUSTOM_First.*\n.*D001_Source/s)
    expect(patched).toMatch(/'C099_Source'.*\n.*'CUSTOM_First': CUSTOM_First\.impl,\n.*'D001_Source'/s)
  })

  it('is idempotent when card already present', () => {
    const existing = `// GENERATED ...
import { CUSTOM_X } from './community/CUSTOM_X'

export const ALL_CARD_IMPLS: Readonly<Record<string, CardImpl>> = {
  'CUSTOM_X': CUSTOM_X.impl,
}

export type AllCardImpls = typeof ALL_CARD_IMPLS
`
    expect(patchRegisterAll(existing, { card_id: 'CUSTOM_X' })).toBe(existing)
  })
})

describe('patchCatalogGenerated', () => {
  const catalogWithCommunity = (community: string) => `// generated
const catalogDeckC: readonly GeneratedCatalogCardDefinition[] = [
  {
    "id": "C099_Source",
    "name": "C",
    "deck": "C",
    "number": 99,
    "desc": [],
    "kind": "minor"
  },
]

const catalogDeckCommunity: readonly GeneratedCatalogCardDefinition[] = [
${community}]

const catalogDeckD: readonly GeneratedCatalogCardDefinition[] = [
  {
    "id": "D001_Source",
    "name": "D",
    "deck": "D",
    "number": 1,
    "desc": [],
    "kind": "minor"
  },
]

export const catalogCardDefinitions: readonly GeneratedCatalogCardDefinition[] = [
  ...catalogDeckC,
  ...catalogDeckCommunity,
  ...catalogDeckD,
]
`
  const baseCatalog = catalogWithCommunity('')
  const communityEntry = (id: string) => `  {
    "id": "${id}",
    "name": "${id}",
    "deck": "community",
    "number": 0,
    "desc": [],
    "kind": "minor"
  },
`
  const communityCard = (id: string) => `
import { defineMinorCard } from '../card-source'
export const ${id} = defineMinorCard({
  meta: { id: '${id}', name: '${id}', deck: 'community', number: 0, desc: [], cost: {}, vp: 0 },
  impl: {},
})
`.trim()

  const communityIds = (catalog: string) => {
    const chunk = catalog.slice(catalog.indexOf('const catalogDeckCommunity'), catalog.indexOf('const catalogDeckD'))
    return [...chunk.matchAll(/"id": "([^"]+)"/g)].map((match) => match[1])
  }

  it('inserts the card into the community chunk in id order', () => {
    const catalog = catalogWithCommunity(communityEntry('CUSTOM_Alpha') + communityEntry('CUSTOM_Omega'))
    const patched = patchCatalogGenerated(catalog, {
      card_id: 'CUSTOM_Middle',
      card_type: 'minor',
      card_content: communityCard('CUSTOM_Middle'),
    })
    expect(communityIds(patched)).toEqual(['CUSTOM_Alpha', 'CUSTOM_Middle', 'CUSTOM_Omega'])
    const last = patchCatalogGenerated(catalog, {
      card_id: 'CUSTOM_Zeta',
      card_type: 'minor',
      card_content: communityCard('CUSTOM_Zeta'),
    })
    expect(communityIds(last)).toEqual(['CUSTOM_Alpha', 'CUSTOM_Omega', 'CUSTOM_Zeta'])
  })

  it('inserts new Card Source metadata in id order', () => {
    const cardContent = `
import { defineMinorCard } from '../card-source'
const CARD_ID = 'CUSTOM_First'
export const CUSTOM_First = defineMinorCard({
  meta: { id: CARD_ID, name: 'First', deck: 'community', number: 0, desc: [], cost: {}, vp: 1 },
  impl: { effect: { id: CARD_ID } },
})
`.trim()
    const patched = patchCatalogGenerated(baseCatalog, {
      card_id: 'CUSTOM_First',
      card_type: 'minor',
      card_content: cardContent,
    })
    expect(communityIds(patched)).toEqual(['CUSTOM_First'])
    expect(patched).toContain(`"kind": "minor"`)
    expect(patched).toContain(`"vp": 1`)
  })

  it('is idempotent when catalog already contains the card', () => {
    expect(patchCatalogGenerated(baseCatalog, {
      card_id: 'C099_Source',
      card_type: 'minor',
      card_content: '',
    })).toBe(baseCatalog)
  })
})
