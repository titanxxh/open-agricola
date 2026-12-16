import { describe, expect, it } from 'vitest'
import { GameSession } from '../game/authoritative-session'
import { stabilizeRandomHands } from './_helpers/stabilize-random-hands'
import { revealRoundSpaces } from './_helpers/session-fixtures'
import { getCardEffect, computeExtraSowableFields } from '../../shared/cards/card-effects'
import { reap } from '../../shared/actions/effects/reap'
import { meetsCardPrerequisites } from '../../shared/cards/helpers/prerequisites'
import { getPlayerBakeRates } from '../../shared/cards/helpers/exchange-registry'
import { computeScores } from '../../shared/domain/scoring'

import '../../shared/cards/D/D025_WitchesDanceFloor'
import { D025_WitchesDanceFloor } from '../../shared/cards/D/D025_WitchesDanceFloor'

const CARD_ID = 'D025_WitchesDanceFloor'

const setup = () => {
  const session = new GameSession(42)
  stabilizeRandomHands(session.state.players)
  const state = session.getState().state
  state.players = state.players.slice(0, 2)
  state.currentPlayerIndex = 0
  return session
}

describe('D025_WitchesDanceFloor session', () => {
  describe('card identity flags', () => {
    it('all 6 identity flags are true on the card definition', () => {
      expect(D025_WitchesDanceFloor.providesField).toBe(true)
      expect(D025_WitchesDanceFloor.providesOccupation).toBe(true)
      expect(D025_WitchesDanceFloor.fireplaceIdentity).toBe(true)
      expect(D025_WitchesDanceFloor.mustBePlayedViaMinorAction).toBe(true)
      expect(D025_WitchesDanceFloor.isCookery).toBe(true)
      expect(D025_WitchesDanceFloor.isBaking).toBe(true)
    })
  })

  describe('field prerequisite counting', () => {
    it('1 real field + D25 in minorPlayed satisfies "2 Fields" prerequisite', () => {
      const session = setup()
      const state = session.getState().state
      const player = state.players[0]!
      player.fields = [{ row: 0, col: 0, stacks: [] }]
      player.minorPlayed.push(CARD_ID)

      expect(
        session.withCtx(() => meetsCardPrerequisites(player, { prerequisite: '2 Fields' }, state.round, state)),
      ).toBe(true)
    })

    it('0 real fields + D25 in minorPlayed does NOT satisfy "2 Fields"', () => {
      const session = setup()
      const state = session.getState().state
      const player = state.players[0]!
      player.fields = []
      player.minorPlayed.push(CARD_ID)

      expect(
        session.withCtx(() => meetsCardPrerequisites(player, { prerequisite: '2 Fields' }, state.round, state)),
      ).toBe(false)
    })
  })

  describe('player.fields.length unchanged by D25', () => {
    it('pushing D25 into minorPlayed does not change fields array length', () => {
      const session = setup()
      const state = session.getState().state
      const player = state.players[0]!
      player.fields = [{ row: 0, col: 0, stacks: [] }]
      const lengthBefore = player.fields.length
      player.minorPlayed.push(CARD_ID)
      expect(player.fields.length).toBe(lengthBefore)
    })
  })

  describe('occupation prerequisite counting', () => {
    it('2 occupations + D25 in extraOccupationsFromCards satisfies "3 Occupations"', () => {
      const session = setup()
      const state = session.getState().state
      const player = state.players[0]!
      player.occupationPlayed = ['X_OccA', 'X_OccB']
      player.extraOccupationsFromCards = [CARD_ID]

      expect(
        session.withCtx(() => meetsCardPrerequisites(player, { prerequisite: '3 Occupations' }, state.round, state)),
      ).toBe(true)
    })

    it('2 occupations without D25 does NOT satisfy "3 Occupations"', () => {
      const session = setup()
      const state = session.getState().state
      const player = state.players[0]!
      player.occupationPlayed = ['X_OccA', 'X_OccB']
      player.extraOccupationsFromCards = []

      expect(
        session.withCtx(() => meetsCardPrerequisites(player, { prerequisite: '3 Occupations' }, state.round, state)),
      ).toBe(false)
    })
  })

  describe('anytime exchanges (isCookery + exchange list)', () => {
    it('card definition has isCookery=true and at least one anytime exchange with food output', () => {
      expect(D025_WitchesDanceFloor.isCookery).toBe(true)
      const anytimeExchanges = (D025_WitchesDanceFloor.exchanges ?? []).filter(
        (ex) => (ex.triggers ?? []).includes('anytime'),
      )
      expect(anytimeExchanges.length).toBeGreaterThan(0)
      const hasFoodOutput = anytimeExchanges.some(
        (ex) => (ex.to as Record<string, number>).food > 0,
      )
      expect(hasFoodOutput).toBe(true)
    })
  })

  describe('bake-rate registry', () => {
    it('getPlayerBakeRates includes D25 with rate 2 when D25 is in minorPlayed', () => {
      const session = setup()
      const state = session.getState().state
      const player = state.players[0]!
      player.minorPlayed.push(CARD_ID)

      const rates = getPlayerBakeRates(player)
      const d25Rate = rates.find((r) => r.cardId === CARD_ID)
      expect(d25Rate).toBeDefined()
      expect(d25Rate?.rate).toBe(2)
    })

    it('getPlayerBakeRates does NOT include D25 when not in minorPlayed', () => {
      const session = setup()
      const state = session.getState().state
      const player = state.players[0]!

      const rates = getPlayerBakeRates(player)
      const d25Rate = rates.find((r) => r.cardId === CARD_ID)
      expect(d25Rate).toBeUndefined()
    })
  })

  describe('virtual field sow', () => {
    it('D25 virtual tile appears in computeExtraSowableFields when card is in minorPlayed', () => {
      const session = setup()
      const state = session.getState().state
      const player = state.players[0]!
      player.fields = []
      player.minorPlayed.push(CARD_ID)

      const extras = session.withCtx(() => computeExtraSowableFields(player))
      const d25Field = extras.find((f) => f.sourceCard === CARD_ID)
      expect(d25Field).toBeDefined()
      expect(d25Field?.tile).toEqual({ row: -1, col: 4025 })
      expect(d25Field?.allowedCrops).toContain('grain')
      expect(d25Field?.allowedCrops).toContain('vegetable')
    })

    it('D25 virtual tile NOT present when card is not in minorPlayed', () => {
      const session = setup()
      const state = session.getState().state
      const player = state.players[0]!

      const extras = session.withCtx(() => computeExtraSowableFields(player))
      const d25Field = extras.find((f) => f.sourceCard === CARD_ID)
      expect(d25Field).toBeUndefined()
    })

    it('D25 virtual tile NOT present when crop already exists on the virtual field', () => {
      const session = setup()
      const state = session.getState().state
      const player = state.players[0]!
      player.minorPlayed.push(CARD_ID)
      if (!player.cardStates) player.cardStates = {}
      if (!player.cardStates[CARD_ID]) player.cardStates[CARD_ID] = {}
      player.cardStates[CARD_ID].extraData = { cardFieldStacks: [{ crop: 'grain', remaining: 3 }] }

      const extras = session.withCtx(() => computeExtraSowableFields(player))
      const d25Field = extras.find((f) => f.sourceCard === CARD_ID)
      expect(d25Field).toBeUndefined()
    })

    it('onSowExtraField: grain sow deducts resource and stores cardFieldStacks', () => {
      const session = setup()
      const state = session.getState().state
      const player = state.players[0]!
      player.minorPlayed.push(CARD_ID)
      player.resources.grain = 1

      const effect = session.withCtx(() => getCardEffect(CARD_ID))
      expect(effect).toBeDefined()
      const handled = session.withCtx(() => effect!.onSowExtraField!(player, { row: -1, col: 4025 }, 'grain'))
      expect(handled).toBe(true)

      expect(player.resources.grain).toBe(0)
      const stacks = player.cardStates?.[CARD_ID]?.extraData?.cardFieldStacks as
        | { crop: string; remaining: number }[]
        | undefined
      expect(stacks).toEqual([{ crop: 'grain', remaining: 3 }])
    })

    it('onSowExtraField: vegetable sow deducts resource and stores cardFieldStacks with remaining=2', () => {
      const session = setup()
      const state = session.getState().state
      const player = state.players[0]!
      player.minorPlayed.push(CARD_ID)
      player.resources.vegetable = 1

      const effect = session.withCtx(() => getCardEffect(CARD_ID))!
      const handled = session.withCtx(() => effect.onSowExtraField!(player, { row: -1, col: 4025 }, 'vegetable'))
      expect(handled).toBe(true)

      expect(player.resources.vegetable).toBe(0)
      const stacks = player.cardStates?.[CARD_ID]?.extraData?.cardFieldStacks as
        | { crop: string; remaining: number }[]
        | undefined
      expect(stacks).toEqual([{ crop: 'vegetable', remaining: 2 }])
    })

    it('onSowExtraField: returns false for wrong tile', () => {
      const session = setup()
      const state = session.getState().state
      const player = state.players[0]!
      player.minorPlayed.push(CARD_ID)
      player.resources.grain = 1

      const effect = session.withCtx(() => getCardEffect(CARD_ID))!
      const handled = session.withCtx(() => effect.onSowExtraField!(player, { row: 0, col: 0 }, 'grain'))
      expect(handled).toBe(false)
    })
  })

  describe('virtual field harvest — grain', () => {
    it('onHarvestFieldPhase harvests 1 grain and decrements remaining', () => {
      const session = setup()
      const state = session.getState().state
      const player = state.players[0]!
      player.minorPlayed.push(CARD_ID)
      player.resources.grain = 0
      if (!player.cardStates) player.cardStates = {}
      if (!player.cardStates[CARD_ID]) player.cardStates[CARD_ID] = {}
      player.cardStates[CARD_ID].extraData = { cardFieldStacks: [{ crop: 'grain', remaining: 3 }] }

      session.withCtx(() => reap(state, player))

      expect(player.resources.grain).toBe(1)
      const stacks = player.cardStates[CARD_ID]?.extraData?.cardFieldStacks as
        | { crop: string; remaining: number }[]
        | undefined
      expect(stacks).toEqual([{ crop: 'grain', remaining: 2 }])
    })
  })

  describe('virtual field harvest — vegetable (2 rounds)', () => {
    it('harvests 1 vegetable each round and clears crop after second harvest', () => {
      const session = setup()
      const state = session.getState().state
      const player = state.players[0]!
      player.minorPlayed.push(CARD_ID)
      player.resources.vegetable = 0
      if (!player.cardStates) player.cardStates = {}
      if (!player.cardStates[CARD_ID]) player.cardStates[CARD_ID] = {}
      player.cardStates[CARD_ID].extraData = { cardFieldStacks: [{ crop: 'vegetable', remaining: 2 }] }

      session.withCtx(() => reap(state, player))
      expect(player.resources.vegetable).toBe(1)
      const afterFirst = player.cardStates[CARD_ID]?.extraData?.cardFieldStacks as
        | { crop: string; remaining: number }[]
        | undefined
      expect(afterFirst).toEqual([{ crop: 'vegetable', remaining: 1 }])

      session.withCtx(() => reap(state, player))
      expect(player.resources.vegetable).toBe(2)
      const afterSecond = player.cardStates[CARD_ID]?.extraData?.cardFieldStacks
      expect(afterSecond).toEqual([null])
    })
  })

  describe('CookingHearth with D25 present — D25 returned on purchase', () => {
    it('D25 is removed from minorPlayed / extraOccupationsFromCards / cardStates when used to buy CookingHearth1', () => {
      const session = setup()
      const state = session.getState().state
      state.currentPlayerIndex = 0

      const player = state.players[0]!
      player.resources.clay = 10
      player.minorPlayed.push(CARD_ID)
      player.playedCards.push(`minor:${CARD_ID}`)
      player.extraOccupationsFromCards = player.extraOccupationsFromCards ?? []
      player.extraOccupationsFromCards.push(CARD_ID)
      if (!player.cardStates) player.cardStates = {}
      if (!player.cardStates[CARD_ID]) player.cardStates[CARD_ID] = {}
      player.cardStates[CARD_ID].extraData = { cardFieldStacks: [{ crop: 'grain', remaining: 3 }] }

      if (!state.availableMajorImprovements.includes('Major_CookingHearth1')) {
        state.availableMajorImprovements.push('Major_CookingHearth1')
      }
      revealRoundSpaces(state, 'major-improvement')
      session.loadState(state)

      let resp = session.takeAction(0, 'major-improvement')
      expect(resp.ok).toBe(true)
      expect(resp.interaction.stateId).toBe('wait')

      const cookingHearthOption = resp.interaction.stateId === 'wait'
        ? resp.interaction.request.options?.find((o) => o.value === 'Major_CookingHearth1')
        : undefined
      expect(cookingHearthOption).toBeDefined()
      resp = session.resolveChoice(0, cookingHearthOption!.value)
      expect(resp.ok).toBe(true)

      let maxSteps = 10
      while (resp.interaction.stateId === 'wait' && maxSteps-- > 0) {
        const d25Option = resp.interaction.request.options?.find((o) => o.value.includes(CARD_ID))
        const skipOption = resp.interaction.request.options?.find((o) => o.value === '__skip__')
        const choiceValue = d25Option?.value ?? skipOption?.value ?? resp.interaction.request.options?.[0]?.value
        if (!choiceValue) break
        resp = session.resolveChoice(0, choiceValue)
      }

      expect(resp.ok).toBe(true)

      const playerAfter = resp.state.players[0]!

      expect(playerAfter.improvements).toContain('Major_CookingHearth1')

      expect(playerAfter.minorPlayed).not.toContain(CARD_ID)
      expect(playerAfter.extraOccupationsFromCards ?? []).not.toContain(CARD_ID)
      expect(playerAfter.cardStates?.[CARD_ID]).toBeUndefined()

      expect(resp.state.availableMajorImprovements).not.toContain(CARD_ID)
    })
  })

  describe('CookingHearth affordance — D25 counts as Fireplace even with 0 clay', () => {
    it('isMajorImprovementPlayable(Major_CookingHearth1) is true when D25 is in play and fee resources are absent', async () => {
      const { isMajorImprovementPlayable } = await import(
        '../../shared/actions/helpers/improvement-helpers'
      )
      const session = setup()
      const state = session.getState().state
      const player = state.players[0]!
      player.resources.clay = 0
      player.minorPlayed.push(CARD_ID)
      player.playedCards.push(`minor:${CARD_ID}`)
      player.extraOccupationsFromCards = player.extraOccupationsFromCards ?? []
      player.extraOccupationsFromCards.push(CARD_ID)
      if (!state.availableMajorImprovements.includes('Major_CookingHearth1')) {
        state.availableMajorImprovements.push('Major_CookingHearth1')
      }
      expect(session.withCtx(() => isMajorImprovementPlayable(state, player, 'Major_CookingHearth1'))).toBe(true)
    })
  })

  describe('mustBePlayedViaMinorAction guard (smoke)', () => {
    it('D25 has mustBePlayedViaMinorAction=true', () => {
      expect(D025_WitchesDanceFloor.mustBePlayedViaMinorAction).toBe(true)
    })
  })

  describe('scoring — field count unchanged by D25', () => {
    it('D25 does not inflate the "fields" score category beyond player.fields.length', () => {
      const session = setup()
      const state = session.getState().state
      const player = state.players[0]!
      player.fields = [
        { row: 0, col: 0, stacks: [] },
        { row: 0, col: 1, stacks: [] },
      ]
      player.minorPlayed.push(CARD_ID)
      player.playedCards.push(`minor:${CARD_ID}`)
      session.loadState(state)

      const scoringState = session.getState().state
      const summaries = session.withCtx(() => computeScores(scoringState))
      const p0Summary = summaries[0]!
      const fieldsCat = p0Summary.categories.find((c) => c.key === 'fields')
      expect(fieldsCat).toBeDefined()
      expect(fieldsCat?.quantity).toBe(2)
    })
  })

  describe('scoring — no double-count of D25 VP', () => {
    it('D25 appears at most once in the "cards" scoring entries', () => {
      const session = setup()
      const state = session.getState().state
      const player = state.players[0]!
      player.minorPlayed.push(CARD_ID)
      player.playedCards.push(`minor:${CARD_ID}`)
      session.loadState(state)

      const scoringState = session.getState().state
      const summaries = session.withCtx(() => computeScores(scoringState))
      const p0Summary = summaries[0]!
      const cardsCat = p0Summary.categories.find((c) => c.key === 'cards')
      expect(cardsCat).toBeDefined()

      const d25Entries = (cardsCat?.entries ?? []).filter(
        (e) => 'cardId' in e && e.cardId === CARD_ID,
      )
      expect(d25Entries.length).toBe(1)
      expect(d25Entries[0]?.score).toBe(0)
    })
  })
})
