import type { CardFieldSlot } from '../../shared/cards/helpers/card-field'
import { type SessionResponse } from '../game/authoritative-session'
import { setWorkersAtHome } from '../../shared/domain/player'

import { describe, expect, it, afterEach } from 'vitest'
import { GameSession } from '../game/authoritative-session'
import { stabilizeRandomHands } from './_helpers/stabilize-random-hands'
import { computeExtraSowableFields } from '../../shared/cards/card-effects'
import { reap } from '../../shared/actions/effects/reap'

import { markAllWorkersUsed } from '../../shared/domain/player'
import '../../shared/cards/E/E072_ArtichokeField'
import assert from 'node:assert/strict'
import { assertRejectedUnchanged } from './_helpers/negative-rule-audit'
import * as audit41Private from './_helpers/audit/ae-negative-41-private'

const artichokeFood = (flow: unknown): number => {
  if (!flow || typeof flow !== 'object') return 0
  const node = flow as { type?: string; actionId?: string; sourceCard?: string; params?: { food?: number }; children?: unknown[] }
  const own = node.type === 'leaf' && node.actionId === 'gain' && node.sourceCard === 'E072_ArtichokeField' ? node.params?.food ?? 0 : 0
  return own + (node.children ?? []).reduce<number>((sum, child) => sum + artichokeFood(child), 0)
}

const CARD_ID = 'E072_ArtichokeField'
const ROW = -1
const COL = 5072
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

describe('E072_ArtichokeField session', () => {
  describe('extra sowable field', () => {
    it('registers as extra sowable field when empty', () => {
      const session = setup({ grain: 1 })
      const state = session.getState().state
      const player = state.players[0]!
      const extras = session.withCtx(() => computeExtraSowableFields(player))
      expect(extras.length).toBe(1)
      expect(extras[0].tile).toEqual({ row: ROW, col: COL })
      expect(extras[0].allowedCrops).toContain('grain')
      expect(extras[0].allowedCrops).toContain('vegetable')
      expect(extras[0].sourceCard).toBe(CARD_ID)
    })

    it('not sowable when already has crop', () => {
      const session = setup({ grain: 2 })
      const state = session.getState().state
      const player = state.players[0]!
      player.cardStates[CARD_ID] = {
        extraData: { cardFieldStacks: [{ crop: 'grain', remaining: 3 }] },
      }
      const extras = session.withCtx(() => computeExtraSowableFields(player))
      expect(extras.length).toBe(0)
    })
  })

  describe('sowing', () => {
    it('sowing grain stores crop data (remaining=3)', () => {
      const session = setup({ grain: 2 })

      let resp = session.takeAction(0, 'grain-utilization')
      expect(resp.ok).toBe(true)
      expect(resp.ok).toBe(true)
      expect(resp.interaction.stateId).toBe('wait')

      resp = session.commitSelectionChoice(0, {
        crops: [{ row: ROW, col: COL, crop: 'grain' }],
      })
      expect(resp.ok).toBe(true)
      expect(resp.state.players[0]!.resources.grain).toBe(1)

      const cardState = resp.state.players[0]!.cardStates[CARD_ID]
      const stacks = cardState?.extraData?.cardFieldStacks as CardFieldSlot[] | undefined
      expect(stacks).toBeDefined()
      expect(stacks?.[0]?.crop).toBe('grain')
      expect(stacks?.[0]?.remaining).toBe(3)
    })

    it('sowing vegetable stores crop data (remaining=2)', () => {
      const session = setup({ vegetable: 2 })

      let resp = session.takeAction(0, 'grain-utilization')
      expect(resp.ok).toBe(true)
      expect(resp.ok).toBe(true)

      resp = session.commitSelectionChoice(0, {
        crops: [{ row: ROW, col: COL, crop: 'vegetable' }],
      })
      expect(resp.ok).toBe(true)
      expect(resp.state.players[0]!.resources.vegetable).toBe(1)

      const stacks = resp.state.players[0]!.cardStates[CARD_ID]?.extraData?.cardFieldStacks as CardFieldSlot[] | undefined
      expect(stacks?.[0]?.crop).toBe('vegetable')
      expect(stacks?.[0]?.remaining).toBe(2)
    })

    it('makes sow doable when only card field exists (no empty regular fields)', () => {
      const session = setup({
        grain: 1,
        fields: [{ row: 0, col: 0, stacks: [{ kind: 'grain', remaining: 2 }] }],
      })

      const resp = session.takeAction(0, 'grain-utilization')
      expect(resp.ok).toBe(true)
      expect(resp.ok).toBe(true)
      expect(resp.interaction.stateId).toBe('wait')
    })
  })

  describe('harvest', () => {
    it('harvest decrements remaining + gains crop + gains 1 bonus food', () => {
      const session = setup({
        round: 4,
        grain: 0,
      })

      const state = session.getState().state
      const player = state.players[0]!
      player.cardStates[CARD_ID] = {
        extraData: { cardFieldStacks: [{ crop: 'grain', remaining: 3 }] },
      }
      for (const p of state.players) {
        p.resources.food = 10
      }
      session.loadState(state)

      const resp = session.performRoundEnd()
      const playerAfter = resp.state.players[0]!

      expect(playerAfter.resources.grain).toBe(1)
      const stacks = playerAfter.cardStates[CARD_ID]?.extraData?.cardFieldStacks as CardFieldSlot[] | undefined
      expect(stacks).toBeDefined()
      expect(stacks?.[0]?.remaining).toBe(2)
      expect(resp.state.events.filter((event) => event.type === 'resource.moved'
        && event.sourceCardId === CARD_ID && event.to.kind === 'player' && event.to.playerId === playerAfter.id)
        .map((event) => event.type === 'resource.moved' ? event.resources : {})).toEqual([{ grain: 1 }, { food: 1 }])
    })

    it('crop cleared when remaining reaches 0', () => {
      const session = setup({
        round: 4,
        grain: 0,
      })

      const state = session.getState().state
      const player = state.players[0]!
      player.cardStates[CARD_ID] = {
        extraData: { cardFieldStacks: [{ crop: 'grain', remaining: 1 }] },
      }
      for (const p of state.players) {
        p.resources.food = 10
      }
      session.loadState(state)

      const resp = session.performRoundEnd()
      const playerAfter = resp.state.players[0]!

      expect(playerAfter.resources.grain).toBe(1)
      const stacks = playerAfter.cardStates[CARD_ID]?.extraData?.cardFieldStacks as CardFieldSlot[] | undefined
      expect(stacks ?? []).toEqual([null])
    })

    it('multi-harvest food totals equal reference expectation (3 grain → 3 food bonus)', () => {
      const session = setup()
      const state = session.getState().state
      const player = state.players[0]!
      player.minorPlayed.push(CARD_ID)
      player.resources.food = 0
      player.resources.grain = 0
      player.cardStates[CARD_ID] = {
        extraData: { cardFieldStacks: [{ crop: 'grain', remaining: 3 }] },
      }
      session.loadState(state)

      let bonusFood = 0
      for (let i = 0; i < 4; i++) {
        bonusFood += artichokeFood(session.withCtx(() => reap(state, player)).reactionFlow)
      }
      expect(player.resources.grain).toBe(3)
      expect(player.resources.food).toBe(0)
      expect(bonusFood).toBe(3)
      expect(player.cardStates[CARD_ID]?.extraData?.cardFieldStacks ?? []).toEqual([null])
    })

    it('multi-harvest food totals equal reference expectation (2 vegetable → 2 food bonus)', () => {
      const session = setup()
      const state = session.getState().state
      const player = state.players[0]!
      player.minorPlayed.push(CARD_ID)
      player.resources.food = 0
      player.resources.vegetable = 0
      player.cardStates[CARD_ID] = {
        extraData: { cardFieldStacks: [{ crop: 'vegetable', remaining: 2 }] },
      }
      session.loadState(state)

      let bonusFood = 0
      for (let i = 0; i < 3; i++) {
        bonusFood += artichokeFood(session.withCtx(() => reap(state, player)).reactionFlow)
      }
      expect(player.resources.vegetable).toBe(2)
      expect(player.resources.food).toBe(0)
      expect(bonusFood).toBe(2)
      expect(player.cardStates[CARD_ID]?.extraData?.cardFieldStacks ?? []).toEqual([null])
    })

    it('no harvest crop → no bonus food (parity with the reference "harvested>=1" guard)', () => {
      const session = setup()
      const state = session.getState().state
      const player = state.players[0]!
      player.minorPlayed.push(CARD_ID)
      player.resources.food = 0
      session.loadState(state)

      const result = session.withCtx(() => reap(state, player))
      expect(player.resources.food).toBe(0)
      expect(artichokeFood(result.reactionFlow)).toBe(0)
    })

    it('harvest returns the bonus food as a gain leaf', () => {
      const session = setup()
      const state = session.getState().state
      const player = state.players[0]!
      player.minorPlayed.push(CARD_ID)
      player.cardStates[CARD_ID] = {
        extraData: { cardFieldStacks: [{ crop: 'vegetable', remaining: 2 }] },
      }
      session.loadState(state)

      const foodBefore = player.resources.food
      const vegBefore = player.resources.vegetable
      const result = session.withCtx(() => reap(state, player))
      expect(player.resources.vegetable).toBe(vegBefore + 1)
      expect(player.resources.food).toBe(foodBefore)
      expect(artichokeFood(result.reactionFlow)).toBe(1)
    })
  })
})

describe('E072 Artichoke Field parity', () => {
  const CARD_ID = 'E072_ArtichokeField'

  const FILLER = '__test_placeholder__'

  const OCCUPATIONS = ['A100_Curator', 'A116_WoodCutter']

  const setup = ({
    played = false, occupations = 2, wood = 1, grain = 0, vegetable = 0,
    cardCrop, round = 14, ordinaryFields = 0,
  }: {
    played?: boolean
    occupations?: number
    wood?: number
    grain?: number
    vegetable?: number
    cardCrop?: { crop: 'grain' | 'vegetable'; remaining: number }
    round?: number
    ordinaryFields?: number
  } = {}) => {
    const session = new GameSession(6072, undefined, { playerCount: 2 })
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
    owner.resources.wood = wood
    owner.resources.grain = grain
    owner.resources.vegetable = vegetable
    owner.fields = Array.from({ length: ordinaryFields }, (_, col) => ({
      row: 2, col: col + 1, stacks: [],
    }))
    if (cardCrop) {
      owner.cardStates[CARD_ID] = { extraData: { cardFieldStacks: [cardCrop] } }
    }
    if (round === 4) {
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

  it('E072 S1: two occupations and one wood play Artichoke Field for one printed point', () => {
    const response = play(setup())

    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.minorPlayed).toContain(CARD_ID)
    expect(response.state.players[0]!.resources.wood).toBe(0)
    expect(response.scores[0]!.categories.find((category) => category.key === 'cards')?.entries)
      .toContainEqual(expect.objectContaining({ cardId: CARD_ID, score: 1 }))
  })

  it('E072 S2: fewer than two occupations keep Artichoke Field unavailable', () => {
    const response = enterMinor(setup({ occupations: 1 }))

    expect(options(response).some((option) => option.value === CARD_ID)).toBe(false)
    expect(response.state.players[0]!.minorHand).toContain(CARD_ID)
    expect(response.state.players[0]!.resources.wood).toBe(1)
  })

  it('E072 S7: Artichoke Field is excluded from ordinary-field scoring', () => {
    const response = setup({ played: true, wood: 0, ordinaryFields: 1 }).getState()

    expect(response.scores[0]!.categories.find((category) => category.key === 'fields'))
      .toMatchObject({ quantity: 1, total: -1 })
  })
})

describe('ae-negative-41-private', () => {
  const { sessions, ok, save, setup, finish, play, next, complete, enterSow, cardSow, slots, occupations } = audit41Private
  afterEach(() => sessions.splice(0).forEach(s => s.dispose()))
  it('E072 N1 actual wood paid purchase and a paid vegetable sow reap one vegetable plus exactly one food on natural harvest',()=>{
   const s=setup('E072_ArtichokeField',st=>{occupations(st);Object.assign(st.players[0]!.resources,{wood:1,vegetable:1})},false,4),bought=play(s,'E072_ArtichokeField');assert.equal(bought.state.players[0]!.resources.wood,0);next(s,bought);next(s,finish(s,ok(s.takeAction(1,'reed-bank'))));const planted=finish(s,cardSow(s,ok(s.takeAction(0,'grain-utilization')),'vegetable'));assert.equal(planted.state.players[0]!.resources.vegetable,0);assert.deepEqual(slots(planted,'E072_ArtichokeField'),[{crop:'vegetable',remaining:2}]);const r=complete(s,['clay-pit']);assert.equal(r.state.players[0]!.resources.vegetable,1);assert.equal(r.state.players[0]!.resources.food,97);assert.deepEqual(slots(r,'E072_ArtichokeField'),[{crop:'vegetable',remaining:1}]);save('E072-N1',{bought,planted,r})
  })
  it('E072 N2 invalid wood sow rejects before legal grain seed and an empty card gives no harvest food',()=>{
   const s=setup('E072_ArtichokeField',st=>Object.assign(st.players[0]!.resources,{wood:1,grain:1}),true,4),p=enterSow(s,ok(s.takeAction(0,'grain-utilization')));assert.ok(p.interaction.stateId==='wait'&&p.interaction.request.kind==='farm-select'&&p.interaction.request.farm.farmType==='sow');const f=p.interaction.request.farm.selectableFields.find(f=>f.tile.row<0);assert.ok(f);const bad=assertRejectedUnchanged(s,()=>s.commitSelectionChoice(0,{crops:[{...f.tile,crop:'wood'}]})),r=finish(s,cardSow(s,p,'grain'));assert.equal(r.state.players[0]!.resources.grain,0);assert.equal(r.state.players[0]!.resources.wood,1);const t=setup('E072_ArtichokeField',()=>{},true,4),empty=complete(t,['clay-pit','forest','reed-bank','fishing']);assert.equal(empty.state.players[0]!.resources.food,96);assert.equal(empty.state.players[0]!.resources.vegetable,0);save('E072-N2',{p,bad,r,empty})
  })
  it('E072 N3 a real Festival Planning private reap takes one card crop and gives no harvest-only food',()=>{
   const s=setup('E072_ArtichokeField',st=>{occupations(st);st.players[0]!.resources.grain=1;st.players[0]!.minorHand=['C072_FestivalPlanning']},true,5),planted=finish(s,cardSow(s,ok(s.takeAction(0,'grain-utilization')),'grain'));next(s,planted);next(s,finish(s,ok(s.takeAction(1,'reed-bank'))));const r=play(s,'C072_FestivalPlanning');assert.equal(r.state.round,5);assert.equal(r.state.players[0]!.resources.grain,1);assert.equal(r.state.players[0]!.resources.food,99);assert.deepEqual(slots(r,'E072_ArtichokeField'),[{crop:'grain',remaining:2}]);assert.equal(r.state.players[0]!.resources.begging,0);save('E072-N3',{planted,r})
  })
})
