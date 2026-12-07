import type { CardFieldSlot } from '../../shared/cards/helpers/card-field'
import { type SessionResponse } from '../game/authoritative-session'
import { setWorkersAtHome } from '../../shared/domain/player'
import { autoAdvanceRoundEnd } from './_helpers/round-end'

import { describe, expect, it, afterEach } from 'vitest'
import { GameSession } from '../game/authoritative-session'
import { stabilizeRandomHands } from './_helpers/stabilize-random-hands'
import { getCardEffect, computeExtraSowableFields } from '../../shared/cards/card-effects'
import { reap } from '../../shared/actions/effects/reap'

import { markAllWorkersUsed } from '../../shared/domain/player'
import '../../shared/cards/E/E069_MelonPatch'
import type { ActionFlow } from '../../shared/contract/types'
import assert from 'node:assert/strict'
import { assertRejectedUnchanged } from './_helpers/negative-rule-audit'
import * as audit40Crops from './_helpers/audit/ae-negative-40-crops'

const CARD_ID = 'E069_MelonPatch'
const harvestRounds = [4, 7, 9, 11, 13, 14]

const setup = (options?: {
  withCard?: boolean
  grain?: number
  vegetable?: number
  fields?: { row: number; col: number; stacks: { kind: 'grain' | 'vegetable'; remaining: number }[] }[]
  round?: number
}) => {
  const session = new GameSession(42)
  stabilizeRandomHands(session.state.players)
  const state = session.getState().state
  state.players = state.players.slice(0, 2)
  state.currentPlayerIndex = 0
  state.round = options?.round ?? 1
  state.roundPhase = 'work'
  state.roundActionOrder = state.roundActionOrder.map(() => null)
  state.roundActionOrder[0] = 'grain-utilization'

  const player = state.players[0]!
  player.workersAvailable = options?.round && harvestRounds.includes(options.round) ? 0 : 2
  player.resources.food = 10
  player.resources.grain = options?.grain ?? 0
  player.resources.vegetable = options?.vegetable ?? 0
  player.fields = options?.fields ?? []

  if (options?.withCard ?? true) {
    player.minorPlayed.push(CARD_ID)
  }

  if (options?.round && harvestRounds.includes(options.round)) {
    for (const p of state.players) {
      markAllWorkersUsed(state, p)
    }
  }

  session.loadState(state)
  return session
}

describe('E069_MelonPatch session', () => {
  describe('extra sowable field', () => {
    it('only vegetable is sowable (grain not allowed)', () => {
      const session = setup({ vegetable: 1 })
      const state = session.getState().state
      const player = state.players[0]!
      const extras = session.withCtx(() => computeExtraSowableFields(player))
      expect(extras.length).toBe(1)
      expect(extras[0].tile).toEqual({ row: -1, col: 5069 })
      expect(extras[0].allowedCrops).toEqual(['vegetable'])
      expect(extras[0].sourceCard).toBe(CARD_ID)
    })

    it('grain sow is rejected by onSowExtraField', () => {
      const session = setup({ grain: 1 })
      const state = session.getState().state
      const player = state.players[0]!
      const effect = session.withCtx(() => getCardEffect(CARD_ID))
      expect(effect).toBeDefined()
      const result = session.withCtx(() => effect!.onSowExtraField!(player, { row: -1, col: 5069 }, 'grain'))
      expect(result).toBe(false)
    })

    it('not sowable when already has crop', () => {
      const session = setup({ vegetable: 1 })
      const state = session.getState().state
      const player = state.players[0]!
      player.cardStates[CARD_ID] = {
        extraData: { cardFieldStacks: [{ crop: 'vegetable', remaining: 2 }] },
      }
      const extras = session.withCtx(() => computeExtraSowableFields(player))
      expect(extras.length).toBe(0)
    })
  })

  describe('sowing via session', () => {
    it('sowing vegetable stores crop data (remaining=2)', () => {
      const session = setup({ vegetable: 2 })

      let resp = session.takeAction(0, 'grain-utilization')
      expect(resp.ok).toBe(true)
      expect(resp.ok).toBe(true)
      expect(resp.interaction.stateId).toBe('wait')

      resp = session.commitSelectionChoice(0, {
        crops: [{ row: -1, col: 5069, crop: 'vegetable' }],
      })
      expect(resp.ok).toBe(true)
      expect(resp.state.players[0]!.resources.vegetable).toBe(1)

      const stacks = resp.state.players[0]!.cardStates[CARD_ID]?.extraData?.cardFieldStacks as CardFieldSlot[] | undefined
      expect(stacks?.[0]?.crop).toBe('vegetable')
      expect(stacks?.[0]?.remaining).toBe(2)
    })
  })

  describe('harvest', () => {
    it('harvest decrements remaining', () => {
      const session = setup()
      const state = session.getState().state
      const player = state.players[0]!
      player.cardStates[CARD_ID] = {
        extraData: { cardFieldStacks: [{ crop: 'vegetable', remaining: 2 }] },
      }
      session.loadState(state)

      const vegBefore = player.resources.vegetable
      const flow = session.withCtx(() => reap(state, player)).reactionFlow
      expect(player.resources.vegetable).toBe(vegBefore + 1)
      expect(flow).toBeUndefined()
      const stacks = player.cardStates[CARD_ID]?.extraData?.cardFieldStacks as CardFieldSlot[] | undefined
      expect(stacks?.[0]?.remaining).toBe(1)
    })

    it('non-last veg harvest returns no plow', () => {
      const session = setup()
      const state = session.getState().state
      const player = state.players[0]!
      player.cardStates[CARD_ID] = {
        extraData: { cardFieldStacks: [{ crop: 'vegetable', remaining: 2 }] },
      }
      session.loadState(state)

      const flow = session.withCtx(() => reap(state, player)).reactionFlow
      expect(flow).toBeUndefined()
    })

    it('last veg harvest returns optional plow flow', () => {
      const session = setup()
      const state = session.getState().state
      const player = state.players[0]!
      player.cardStates[CARD_ID] = {
        extraData: { cardFieldStacks: [{ crop: 'vegetable', remaining: 1 }] },
      }
      session.loadState(state)

      const vegBefore = player.resources.vegetable
      const flow = session.withCtx(() => reap(state, player)).reactionFlow
      expect(player.resources.vegetable).toBe(vegBefore + 1)
      const stacks = player.cardStates[CARD_ID]?.extraData?.cardFieldStacks as CardFieldSlot[] | undefined
      expect(stacks ?? []).toEqual([null])
      expect(flow).toBeDefined()
      expect(flow!.type).toBe('parallel')
      const plow = (flow as Extract<ActionFlow, { type: 'parallel' }>).children[0] as Extract<ActionFlow, { type: 'leaf' }>
      expect(plow.actionId).toBe('plow')
      expect(plow.optional).toBe(true)
      expect(plow.sourceCard).toBe(CARD_ID)
    })
  })
})

describe('E069 Melon Patch parity', () => {
  const CARD_ID = 'E069_MelonPatch'

  const FILLER = '__test_placeholder__'

  const VIRTUAL_TILE = { row: -1, col: 5069 }

  const OCCUPATIONS = ['A100_Curator', 'A116_WoodCutter']

  const setup = ({
    played = false, occupations = 2, grain = 0, vegetable = 0,
    cardVegetables, round = 14, ordinaryFields = 0,
  }: {
    played?: boolean
    occupations?: number
    grain?: number
    vegetable?: number
    cardVegetables?: number
    round?: number
    ordinaryFields?: number
  } = {}) => {
    const session = new GameSession(6069, undefined, { playerCount: 2 })
    stabilizeRandomHands(session.state.players)
    const state = session.getState().state
    state.currentPlayerIndex = 0
    state.round = round
    state.roundPhase = 'work'
    state.roundActionOrder = [
      'grain-utilization',
      ...state.roundActionOrder.filter((id) => id !== 'grain-utilization'),
    ]
    state.availableMajorImprovements = []
    state.actionSpaces.forEach((space) => { space.takenBy = [] })
    state.players.forEach((player, index) => {
      setWorkersAtHome(state, player, index === 0 ? 2 : 0)
      player.minorHand = [FILLER]
      player.occupationHand = [FILLER]
      player.minorPlayed = []
      player.occupationPlayed = []
      player.improvements = []
      player.cardStates = {}
      player.fields = []
      Object.assign(player.resources, {
        wood: 0, clay: 0, reed: 0, stone: 0, food: 20, grain: 0, vegetable: 0,
        sheep: 0, boar: 0, cattle: 0, begging: 0,
      })
    })
    const owner = state.players[0]!
    owner.minorHand = played ? [FILLER] : [CARD_ID]
    owner.minorPlayed = played ? [CARD_ID] : []
    owner.occupationPlayed = OCCUPATIONS.slice(0, occupations)
    owner.resources.grain = grain
    owner.resources.vegetable = vegetable
    owner.fields = Array.from({ length: ordinaryFields }, (_, col) => ({
      row: 2, col: col + 1, stacks: [],
    }))
    if (cardVegetables !== undefined) {
      owner.cardStates[CARD_ID] = {
        extraData: {
          cardFieldStacks: [cardVegetables > 0
            ? { crop: 'vegetable', remaining: cardVegetables }
            : null],
        },
      }
      state.players.forEach((player) => markAllWorkersUsed(state, player))
    }
    session.loadState(state)
    return session
  }

  const options = (response: SessionResponse) => response.interaction.stateId === 'wait'
    ? response.interaction.request.options ?? []
    : []

  const enterMinor = (session: GameSession) => {
    let response = session.takeAction(0, 'meeting-place')
    if (response.interaction.stateId !== 'wait') return response
    if (!options(response).some((option) => option.value === CARD_ID)) {
      const improvement = options(response).find((option) =>
        option.value.startsWith('action-improvement-'))
      if (improvement) response = session.resolveChoice(response.interaction.playerIndex, improvement.value)
    }
    return response
  }

  const play = (session: GameSession) => {
    let response = enterMinor(session)
    if (!response.state.players[0]!.minorHand.includes(CARD_ID)) return response
    if (response.interaction.stateId !== 'wait') return response
    const card = options(response).find((option) => option.value === CARD_ID)
    if (card) response = session.resolveChoice(response.interaction.playerIndex, card.value)
    return response
  }

  const enterSow = (session: GameSession) => {
    const response = session.takeAction(0, 'grain-utilization')
    expect(response.ok, response.error).toBe(true)
    expect(response.interaction).toMatchObject({
      stateId: 'wait', request: { kind: 'farm-select', farm: { farmType: 'sow' } },
    })
    return response
  }

  const cardStacks = (response: SessionResponse) =>
    response.state.players[0]!.cardStates[CARD_ID]?.extraData?.cardFieldStacks

  const finishHarvest = (session: GameSession, plow: boolean) => autoAdvanceRoundEnd(session, {
    onChoice: (interaction, currentSession) => {
      if (interaction.request.kind === 'choice' && interaction.sourceCard === CARD_ID) {
        const option = plow
          ? interaction.request.options?.find((candidate) => candidate.value !== '__skip__')
          : interaction.request.options?.find((candidate) => candidate.value === '__skip__')
        expect(option, JSON.stringify(interaction)).toBeDefined()
        return currentSession.resolveChoice(interaction.playerIndex, option!.value)
      }
      if (interaction.request.kind === 'farm-select'
        && interaction.request.farm.farmType === 'plow') {
        expect(plow).toBe(true)
        const tile = interaction.request.farm.selectableTiles[0]
        expect(tile).toBeDefined()
        return currentSession.commitSelectionChoice(interaction.playerIndex, { tile })
      }
      return undefined
    },
  })

  it('E069 S1: two occupations play Melon Patch for free', () => {
    const response = play(setup())

    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.minorPlayed).toContain(CARD_ID)
  })

  it('E069 S2: fewer than two occupations keep Melon Patch unavailable', () => {
    const response = enterMinor(setup({ occupations: 1 }))

    expect(options(response).some((option) => option.value === CARD_ID)).toBe(false)
    expect(response.state.players[0]!.minorHand).toContain(CARD_ID)
  })

  it('E069 S3: Melon Patch accepts vegetable and receives the normal two-vegetable stack', () => {
    const session = setup({ played: true, vegetable: 1 })
    enterSow(session)

    const response = session.commitSelectionChoice(0, {
      crops: [{ ...VIRTUAL_TILE, crop: 'vegetable' }],
    })

    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.resources.vegetable).toBe(0)
    expect(cardStacks(response)).toEqual([{ crop: 'vegetable', remaining: 2 }])
  })

  it('E069 S4: Melon Patch rejects grain atomically and accepts a vegetable retry', () => {
    const session = setup({ played: true, grain: 1, vegetable: 1 })
    enterSow(session)

    const rejected = session.commitSelectionChoice(0, {
      crops: [{ ...VIRTUAL_TILE, crop: 'grain' }],
    })
    expect(rejected.ok).toBe(false)
    expect(rejected.state.players[0]!.resources).toMatchObject({ grain: 1, vegetable: 1 })
    expect(cardStacks(rejected) ?? [null]).toEqual([null])

    const accepted = session.commitSelectionChoice(0, {
      crops: [{ ...VIRTUAL_TILE, crop: 'vegetable' }],
    })
    expect(accepted.ok, accepted.error).toBe(true)
    expect(accepted.state.players[0]!.resources).toMatchObject({ grain: 1, vegetable: 0 })
    expect(cardStacks(accepted)).toEqual([{ crop: 'vegetable', remaining: 2 }])
  })

  it('E069 S5: harvesting a non-last Melon Patch vegetable does not offer a field', () => {
    const response = finishHarvest(setup({ played: true, round: 4, cardVegetables: 2 }), false)

    expect(response.ok, response.error).toBe(true)
    expect(response.state.round).toBe(5)
    expect(response.state.players[0]!.resources.vegetable).toBe(1)
    expect(cardStacks(response)).toEqual([{ crop: 'vegetable', remaining: 1 }])
    expect(response.state.players[0]!.fields).toHaveLength(0)
  })

  it('E069 S6: harvesting the last Melon Patch vegetable may plow one field', () => {
    const response = finishHarvest(setup({ played: true, round: 4, cardVegetables: 1 }), true)

    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.resources.vegetable).toBe(1)
    expect(cardStacks(response)).toEqual([null])
    expect(response.state.players[0]!.fields).toHaveLength(1)
  })

  it('E069 S7: the free Melon Patch field may be declined', () => {
    const response = finishHarvest(setup({ played: true, round: 4, cardVegetables: 1 }), false)

    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.resources.vegetable).toBe(1)
    expect(cardStacks(response)).toEqual([null])
    expect(response.state.players[0]!.fields).toHaveLength(0)
  })

  it('E069 S8: Melon Patch is excluded from ordinary-field scoring', () => {
    const response = setup({ played: true, ordinaryFields: 1 }).getState()

    expect(response.scores[0]!.categories.find((category) => category.key === 'fields'))
      .toMatchObject({ quantity: 1, total: -1 })
  })
})

describe('ae-negative-40-crops', () => {
  const { sessions, ok, save, setup, prerequisites, hand, buy, printed, denyMinor, cardStacks, tileFor, fieldSession, enterCardSow, sowCard, finishToRound } = audit40Crops
  afterEach(() => sessions.splice(0).forEach(s => s.dispose()));
  it('E069 N1 actual hand purchase pays printed cost and meets each prerequisite', () => { const card = 'E069_MelonPatch'; const s = setup(card, 14, st => { hand(st, card); Object.assign(st.players[0]!.resources, {}); }); const r = buy(s, card); assert.ok(r.state.players[0]!.minorPlayed.includes(card)); assert.equal(printed(r, card), 0); assert.ok(r.scores);assert.equal(r.scores[0]!.categories.find(c=>c.key==='fields')?.quantity,0);save("E069-N1-legal", r); const excluded = setup(card, 14, st => { hand(st, card); Object.assign(st.players[0]!.resources, {}); prerequisites(st, 1); }); denyMinor(excluded, card); save("E069-N1-prerequisite", excluded.getState()); });
  it('E069 N3 invalid grain target rejects before a real legal card field sow retry', () => { for (const bad of ['grain'] as const) {
      const card = 'E069_MelonPatch', s = fieldSession(card);
      let r = enterCardSow(s);
      save(`E069-N3-before-${bad}`, r);
      assertRejectedUnchanged(s, () => s.commitSelectionChoice(0, { crops: [{ ...tileFor(card), crop: bad }] }));
      assert.deepEqual(cardStacks(s.getState(), card), []);
      r = ok(s.commitSelectionChoice(0, { crops: [{ ...tileFor(card), crop: 'vegetable' }] }));
      assert.deepEqual(cardStacks(r, card), [{ kind: 'vegetable', remaining: 2 }]);
      assert.equal(r.state.players[0]!.resources.grain, 1);
      save(`E069-N3-retry-${bad}`, r);
  } });
  it('E069 N2 last naturally harvested vegetable may plow once and the real optional plow can be declined', () => { for (const use of [false, true]) {
      const card = 'E069_MelonPatch', s = fieldSession(card);
      let r = sowCard(s, card, 'vegetable');
      assert.deepEqual(cardStacks(r, card), [{ kind: 'vegetable', remaining: 2 }]);
      r = finishToRound(s, 12, use);
      assert.equal(r.state.players[0]!.fields.length, 0);
      assert.equal(r.state.players[0]!.resources.vegetable, 1);
      assert.deepEqual(cardStacks(r, card), [{ kind: 'vegetable', remaining: 1 }]);
      save(`E069-N2-nonlast-${use}`, r);
      r = finishToRound(s, 14, use);
      assert.equal(r.state.players[0]!.fields.length, use ? 1 : 0);
      assert.equal(r.state.players[0]!.resources.vegetable, 2);
      assert.deepEqual(cardStacks(r, card), []);
      save(`E069-N2-last-${use}`, r);
  } });
  it('E069 N4 a full legal farm cannot add a field over an existing room after the last vegetable', () => { const card = 'E069_MelonPatch', s = fieldSession(card, 40, true); let r = sowCard(s, card, 'vegetable'); assert.deepEqual(cardStacks(r,card),[{kind:'vegetable',remaining:2}]); r = finishToRound(s, 14); assert.equal(r.state.players[0]!.fields.length, 13); assert.equal(r.state.players[0]!.roomTiles.length, 2); assert.equal(new Set([...r.state.players[0]!.fields, ...r.state.players[0]!.roomTiles].map(t => `${t.row},${t.col}`)).size, 15); assert.deepEqual(cardStacks(r, card), []); assert.equal(r.state.players[0]!.resources.vegetable, 2); save('E069-N4', r); });
})
