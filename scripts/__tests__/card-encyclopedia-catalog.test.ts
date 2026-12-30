import { describe, expect, it } from 'vitest'
import { minorImprovementCards, occupationCards } from '../../shared/cards/catalog'
import { createMajorImprovementSupply, standardMajorImprovementIds } from '../../shared/cards/major/supply'
import { createMoorSpecialActionCards } from '../../shared/moor/special-action-cards'
import { moorStartCardIds } from '../../shared/moor/start-cards'
import { PARENT_CARD_IDS } from '../../shared/parents'
import { SCAN_CARDS } from '../../shared/scan-cards'
import { seasonIds } from '../../shared/seasons/types'
import type { EncyclopediaSourceKind } from '../../shared/contract/card-encyclopedia'
import { isFghDeck } from '../../shared/contract/fgh-decks'
import { buildEncyclopediaEntries } from '../card-encyclopedia/catalog'
import { loadEncyclopediaSources, type OrdinaryCardSource } from '../card-encyclopedia/sources'

const playerCounts = [1, 2, 3, 4, 5, 6]
const unique = (ids: readonly string[]) => [...new Set(ids)].sort()

const publishedIdentities: Record<EncyclopediaSourceKind, string[]> = {
  card: unique([...minorImprovementCards, ...occupationCards].filter((card) => !isFghDeck(card.deck) && !card.requiresIrrigation).map((card) => card.id)),
  major: unique([
    ...standardMajorImprovementIds,
    ...playerCounts.flatMap((count) => [false, true].flatMap((enableFarmersOfTheMoor) =>
      (createMajorImprovementSupply(count, { enableFarmersOfTheMoor }) ?? []).flatMap((stack) => stack.cardIds))),
  ]),
  parent: unique(PARENT_CARD_IDS),
  moorSpecialAction: unique(playerCounts.flatMap((count) => createMoorSpecialActionCards(count).map((card) => card.id))),
  moorStart: unique(moorStartCardIds),
  season: unique(seasonIds),
  scan: unique(SCAN_CARDS.map((card) => card.id)),
}

const sources = loadEncyclopediaSources(false, false)
const entries = buildEncyclopediaEntries(sources)

describe('card encyclopedia catalog membership (D1)', () => {
  it('adds a classic group with printed deck numbers only when enabled', () => {
    const enabled = buildEncyclopediaEntries(loadEncyclopediaSources(true, false))
    const classic = enabled.filter((entry) => entry.group === 'classic')

    expect(entries.some((entry) => entry.group === 'classic')).toBe(false)
    expect(classic).toEqual(expect.arrayContaining([
      expect.objectContaining({
        sourceId: 'CE203_Shepherd',
        classicDeck: 'CE',
        displayNumber: 'CE203',
        face: { kind: 'card', cardId: 'CE203_Shepherd', cardType: 'occupation' },
      }),
      expect.objectContaining({
        sourceId: 'CI097_Slaughterhouse',
        classicDeck: 'CI',
        displayNumber: 'CI097',
        face: { kind: 'card', cardId: 'CI097_Slaughterhouse', cardType: 'minor' },
      }),
    ]))
    expect(JSON.stringify(enabled.filter((entry) => entry.group !== 'classic'))).toBe(JSON.stringify(entries))
    expect(enabled.slice(entries.length)).toEqual(classic)
  })

  it('adds the F, G and H deck groups after E only when their switch is on', () => {
    const enabled = buildEncyclopediaEntries(loadEncyclopediaSources(false, true))
    const fgh = enabled.filter((entry) => ['F', 'G', 'H'].includes(entry.group))

    expect(entries.some((entry) => ['F', 'G', 'H'].includes(entry.group))).toBe(false)
    expect(['F', 'G', 'H'].map((deck) => fgh.filter((entry) => entry.group === deck).length)).toEqual([168, 168, 168])
    expect(fgh.find((entry) => entry.sourceId === 'G004_ExecutiveBoar')).toMatchObject({
      group: 'G',
      displayNumber: 'G004',
      face: { kind: 'card', cardId: 'G004_ExecutiveBoar', cardType: 'minor' },
    })
    expect(JSON.stringify(enabled.filter((entry) => !['F', 'G', 'H'].includes(entry.group)))).toBe(JSON.stringify(entries))
    const groups = [...new Set(enabled.map((entry) => entry.group))]
    expect(groups.slice(groups.indexOf('E'), groups.indexOf('E') + 5)).toEqual(['E', 'F', 'G', 'H', 'M'])
  })

  it.each(Object.entries(publishedIdentities))('lists exactly the published %s identities', (kind, expected) => {
    expect(expected.length).toBeGreaterThan(0)
    expect(unique(entries.filter((entry) => entry.sourceKind === kind).map((entry) => entry.sourceId))).toEqual(expected)
  })

  it.each([
    ['card:A004_Baseboards', 'card', 'A004_Baseboards'],
    ['major:Major_CookingHearth1', 'major', 'Major_CookingHearth1'],
    ['parent:PR01', 'parent', 'PR01'],
    ['moorSpecialAction:moor-special-1-3-work-market', 'moorSpecialAction', 'moor-special-1-3-work-market'],
    ['moorStart:moor-start-1', 'moorStart', 'moor-start-1'],
    ['season:winter', 'season', 'winter'],
  ])('keys %s by its source kind and stable source id', (key, sourceKind, sourceId) => {
    expect(entries.filter((entry) => entry.key === key).map((entry) => [entry.sourceKind, entry.sourceId])).toEqual([[sourceKind, sourceId]])
  })

  it('gives every entry a unique key', () => {
    expect(new Set(entries.map((entry) => entry.key)).size).toBe(entries.length)
    expect(entries.length).toBe(Object.values(publishedIdentities).reduce((total, ids) => total + ids.length, 0))
  })

  it('drops community, workshop, stub and unsupported-expansion cards fed through the ordinary source', () => {
    expect(sources.ordinaryCards.some((card) => card.id === 'CUSTOM_FixtureHarvester')).toBe(true)
    const counterexample = (id: string, deck: string, kind: OrdinaryCardSource['kind']): OrdinaryCardSource =>
      ({ id, name: id, deck, number: 1, desc: ['not an official card'], cost: { wood: 1 }, kind })
    const contaminated = buildEncyclopediaEntries({
      ...sources,
      ordinaryCards: [
        ...sources.ordinaryCards,
        counterexample('CUSTOM_CommunityHelper', 'community', 'minor'),
        counterexample('CUSTOM_WorkshopDraft', 'CUSTOM', 'occupation'),
        counterexample('STUB_BeforeBakeGainClay', 'STUB', 'minor'),
        counterexample('Z001_FutureExpansion', 'Z', 'minor'),
      ],
    })
    expect(contaminated.map((entry) => entry.key)).toEqual(entries.map((entry) => entry.key))
    expect(entries.filter((entry) => /CUSTOM_|STUB_/.test(entry.sourceId))).toEqual([])
  })
})
