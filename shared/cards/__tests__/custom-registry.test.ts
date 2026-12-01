import { describe, expect, it, beforeEach, vi } from 'vitest'
import {
  registerCustomCard,
  getCustomMinorImprovement,
  getCustomOccupation,
  getCustomMinorImprovementIds,
  getCustomOccupationIds,
  clearCustomCards,
} from '../custom-registry'
import type { CardDefinition } from '../../contract/cards'
import { SessionCardContext, withSessionContext, type CustomCardData } from '../session-card-context'
import { getCardEffect } from '../card-effects'
import { CardRegistry } from '../registry'
import { setActiveCardRegistry } from '../active-registry'

const minorJson: CardDefinition = {
  id: 'CUSTOM_TestMinor',
  name: 'Test Minor',
  deck: 'CUSTOM',
  number: 0,
  desc: ['Test card'],
  cost: { food: 1 },
  vp: 0,
  implemented: true,
}

const occupationJson: CardDefinition = {
  id: 'CUSTOM_TestOcc',
  name: 'Test Occupation',
  deck: 'CUSTOM',
  number: 0,
  desc: ['Test occupation'],
  cost: { food: 1 },
  vp: 0,
  implemented: true,
}

beforeEach(() => {
  clearCustomCards()
  setActiveCardRegistry(new CardRegistry())
})

const registerCustomCardWithOptions = registerCustomCard as unknown as (
  data: CustomCardData,
  options?: { allowGlobal?: boolean },
) => void

const registerLegacyGlobalCard = (data: CustomCardData) =>
  registerCustomCardWithOptions(data, { allowGlobal: true })

describe('registerCustomCard', () => {
  it('registers a minor improvement', () => {
    registerLegacyGlobalCard({ cardType: 'minor', cardJson: minorJson })
    const card = getCustomMinorImprovement('CUSTOM_TestMinor')
    expect(card).not.toBeNull()
    expect(card!.id).toBe('CUSTOM_TestMinor')
  })

  it('registers an occupation', () => {
    registerLegacyGlobalCard({ cardType: 'occupation', cardJson: occupationJson })
    const card = getCustomOccupation('CUSTOM_TestOcc')
    expect(card).not.toBeNull()
    expect(card!.id).toBe('CUSTOM_TestOcc')
  })

  it('returns null for unregistered cards', () => {
    expect(getCustomMinorImprovement('CUSTOM_Unknown')).toBeNull()
    expect(getCustomOccupation('CUSTOM_Unknown')).toBeNull()
  })

  it('warns when global fallback is used without explicit allowGlobal', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})

    registerCustomCard({ cardType: 'minor', cardJson: minorJson })

    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining('CUSTOM_TestMinor'),
    )
    warnSpy.mockRestore()
  })
})

describe('clearCustomCards', () => {
  it('clears all registered cards', () => {
    registerLegacyGlobalCard({ cardType: 'minor', cardJson: minorJson })
    registerLegacyGlobalCard({ cardType: 'occupation', cardJson: occupationJson })
    clearCustomCards()
    expect(getCustomMinorImprovement('CUSTOM_TestMinor')).toBeNull()
    expect(getCustomOccupation('CUSTOM_TestOcc')).toBeNull()
  })
})

it('disposes hypothetical Workshop state without clearing the source rules or warnings', () => {
  const liveWarnings = ['original']
  const live = new SessionCardContext(liveWarnings)
  live.registerCard({ cardType: 'minor', cardJson: minorJson, artUrl: 'minor.png' })
  live.registerCard({ cardType: 'occupation', cardJson: occupationJson })
  live.registerEffect({ id: minorJson.id, maySkipHarvestFieldPhase: true })
  live.registerListener({ id: 'custom-gain', actions: ['gain'], phases: ['after'], handler: () => undefined })

  const warnings: string[] = []
  const branch = live.fork(warnings)
  withSessionContext(branch, () => {
    expect(getCustomOccupation(occupationJson.id)).toEqual(occupationJson)
    expect(getCardEffect(minorJson.id)?.maySkipHarvestFieldPhase).toBe(true)
    expect(branch.customListeners.map(listener => listener.id)).toEqual(['custom-gain'])
    expect(branch.customArtUrls.get(minorJson.id)).toBe('minor.png')
    getCustomMinorImprovement(minorJson.id)!.desc.push('branch only')
    branch.reportWarning('branch warning')
  })
  expect(warnings).toEqual(['branch warning'])
  branch.dispose()
  withSessionContext(live, () => {
    expect(getCustomMinorImprovement(minorJson.id)?.desc).toEqual(['Test card'])
    expect(getCardEffect(minorJson.id)?.maySkipHarvestFieldPhase).toBe(true)
    expect(live.customListeners.map(listener => listener.id)).toEqual(['custom-gain'])
  })
  expect(liveWarnings).toEqual(['original'])
})

describe('ID list functions', () => {
  it('returns minor improvement IDs', () => {
    registerLegacyGlobalCard({ cardType: 'minor', cardJson: minorJson })
    expect(getCustomMinorImprovementIds()).toEqual(['CUSTOM_TestMinor'])
  })

  it('returns occupation IDs', () => {
    registerLegacyGlobalCard({ cardType: 'occupation', cardJson: occupationJson })
    expect(getCustomOccupationIds()).toEqual(['CUSTOM_TestOcc'])
  })

  it('returns empty arrays when nothing registered', () => {
    expect(getCustomMinorImprovementIds()).toEqual([])
    expect(getCustomOccupationIds()).toEqual([])
  })
})
