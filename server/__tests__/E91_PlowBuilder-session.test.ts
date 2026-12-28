import { type SessionResponse } from '../game/authoritative-session'
import { setWorkersAtHome } from '../../shared/domain/player'

import { describe, expect, it, afterEach } from 'vitest'
import { GameSession } from '../game/authoritative-session'
import { stabilizeRandomHands } from './_helpers/stabilize-random-hands'
import {
  readCardExtraData,
  writeCardExtraData,
} from '../../shared/cards/helpers/card-state'
import { dispatchTradeAppliedListener } from '../../shared/actions/helpers/trade-applied-listener'
import { collectComputeChoiceCandidates } from '../../shared/cards/card-listeners'
import { takeMajorImprovementFromSupply } from '../../shared/cards/major/supply'
import { markAllWorkersUsed, setActiveWorkerCount } from '../../shared/domain/player'
import type { InitialStateOptions } from '../../shared/session/state-constants'

import '../../shared/cards/E/E091_PlowBuilder'
import '../../shared/cards/D/D131_CraftsmanshipPromoter'
import type { AnytimeAction } from '../../shared/contract/types'
import assert from 'node:assert/strict'
import { assertRejectedUnchanged } from './_helpers/negative-rule-audit'
import * as audit44Cards from './_helpers/audit/ae-negative-44-cards'
import { createWorkSession } from './_helpers/session-fixtures'

const CARD_ID = 'E091_PlowBuilder'

describe('E091_PlowBuilder session', () => {
  const setup = (round = 4, options?: { joineryUsed?: boolean }) => {
    const session = new GameSession(42)
    stabilizeRandomHands(session.state.players)
    const state = session.getState().state
    state.players = state.players.slice(0, 2)
    state.currentPlayerIndex = 0
    state.round = round
    state.roundPhase = 'work'

    const player = state.players[0]!
    player.occupationHand.push(CARD_ID)
    session.loadState(state)
    session.devPlayCard(0, CARD_ID)

    const st2 = session.getState().state
    const p = st2.players[0]!
    p.improvements.push('Major_Joinery')
    p.resources.food = 5
    if (options?.joineryUsed !== false) {
      writeCardExtraData(p, CARD_ID, 'usedJoineryRound', round)
    }
    session.loadState(st2)

    return session
  }

  const enterActiveInteraction = (session: GameSession) => {
    const resp = session.takeAction(0, 'farmland')
    expect(resp.ok).toBe(true)
    expect(resp.interaction.stateId).toBe('wait')
    return resp
  }

  const setupMinorImprovement = (
    options: InitialStateOptions = { playerCount: 2 },
    revealJoinerySuccessor = false,
  ) => {
    const session = new GameSession(91, undefined, options)
    stabilizeRandomHands(session.state.players)
    const state = session.getState().state
    state.round = 3
    state.roundPhase = 'work'
    state.currentPlayerIndex = 0
    state.players.forEach((player, index) => {
      player.workersAvailable = index === 0 ? 1 : 0
      player.familySize = 1
    })
    const owner = state.players[0]!
    owner.occupationPlayed.push(CARD_ID)
    owner.minorHand = ['B007_Wage']
    owner.resources = {
      ...owner.resources,
      food: 10,
      wood: 5,
      clay: 5,
      stone: 5,
      reed: 5,
    }
    if (revealJoinerySuccessor) takeMajorImprovementFromSupply(state, 'Major_Joinery')
    session.loadState(state)
    return session
  }

  const enterMinorChoice = (session: GameSession) => {
    let resp = session.takeAction(0, 'meeting-place')
    expect(resp.ok).toBe(true)
    expect(resp.interaction.stateId).toBe('wait')
    resp = session.resolveChoice(0, 'action-improvement-1')
    expect(resp.interaction.stateId).toBe('wait')
    return resp
  }

  const setupHarvest = () => {
    const session = new GameSession(91)
    stabilizeRandomHands(session.state.players)
    const state = session.getState().state
    state.players = state.players.slice(0, 2)
    state.currentPlayerIndex = 0
    state.round = 4
    state.roundPhase = 'work'
    state.players.forEach((player, index) => {
      setActiveWorkerCount(player, index === 0 ? 1 : 0)
      markAllWorkersUsed(state, player)
      player.resources.food = 0
    })
    const owner = state.players[0]!
    owner.occupationPlayed.push(CARD_ID)
    owner.minorPlayed.push('D060_LargePottery')
    owner.improvements.push('Major_Joinery')
    owner.resources.wood = 1
    owner.resources.clay = 1
    owner.resources.food = 5
    session.loadState(state)
    return session
  }

  it('does not arm or become available during the work phase of a harvest round', () => {
    const session = setup(4, { joineryUsed: false })
    const state = session.getState().state
    const player = state.players[0]!
    session.withCtx(() => dispatchTradeAppliedListener(
      state,
      player,
      { from: { wood: 1 }, to: { food: 2 }, sourceId: 'Major_Joinery' },
      1,
      undefined,
      [],
      undefined,
      session.actionHooks,
    ))
    expect(readCardExtraData<number>(player, CARD_ID, 'usedJoineryRound')).toBeUndefined()
    session.loadState(state)

    const resp = enterActiveInteraction(session)
    const ids = resp.interaction.anytimeActions.map((a: AnytimeAction) => a.id)
    expect(ids).not.toContain('E91-plow-builder-anytime')
  })

  it('uses Joinery during the real harvest, pays 1 food, and plows 1 field', () => {
    const session = setupHarvest()
    let resp = session.performRoundEnd()
    const useJoinery = resp.interaction.request.options.find((option) => option.value !== '__skip__')!
    resp = session.resolveChoice(0, useJoinery.value)
    expect(resp.ok).toBe(true)

    expect(resp.state.roundPhase).toBe('harvest')
    expect(readCardExtraData<number>(resp.state.players[0]!, CARD_ID, 'usedJoineryRound')).toBe(4)
    expect(resp.interaction.anytimeActions.map((action) => action.id))
      .toContain('E91-plow-builder-anytime')

    resp = session.takeAnytimeAction(0, 'E91-plow-builder-anytime')
    expect(resp.ok).toBe(true)
    expect(resp.interaction.stateId).toBe('wait')
    expect(resp.state.players[0]!.resources.food).toBe(6)
    const tile = resp.interaction.request.farm.selectableTiles[0]
    expect(tile).toBeDefined()
    resp = session.commitSelectionChoice(0, { tile })
    expect(resp.ok).toBe(true)

    const p = resp.state.players[0]!
    expect(p.fields).toContainEqual(expect.objectContaining(tile))
    expect(readCardExtraData<number>(p, CARD_ID, 'plowedRound')).toBe(4)
    expect(resp.interaction.anytimeActions.map((action) => action.id))
      .not.toContain('E91-plow-builder-anytime')
    expect(resp.state.events).toContainEqual(expect.objectContaining({ type: 'farm.fieldPlowed' }))
  })

  it('builds Joinery through a Minor Improvement action and normal payment', () => {
    const session = setupMinorImprovement()
    const before = { ...session.state.players[0]!.resources }
    let resp = enterMinorChoice(session)
    const values = resp.interaction.request.options?.map((option) => option.value) ?? []
    expect(values).toContain('Major_Joinery')
    expect(values).not.toContain('Major_Pottery')

    resp = session.resolveChoice(0, 'Major_Joinery')
    if (resp.interaction.stateId === 'wait' && resp.interaction.promptKey === 'prompt.selectPayment') {
      const payment = resp.interaction.request.options?.find((option) => option.value !== 'cancel')
      expect(payment).toBeDefined()
      resp = session.resolveChoice(0, payment!.value)
    }

    expect(resp.state.players[0]!.resources.wood).toBe(before.wood - 2)
    expect(resp.state.players[0]!.resources.stone).toBe(before.stone - 2)
    expect(resp.state.players[0]!.improvements).toContain('Major_Joinery')
    expect(resp.state.availableMajorImprovements).not.toContain('Major_Joinery')
    expect(resp.state.log.find((entry) => entry.key === 'log.playImprovement')?.params)
      .toMatchObject({ improvements: 'Major_Joinery' })
  })

  it('offers the visible six-player Joinery copy through a Minor Improvement action', () => {
    const session = setupMinorImprovement({ playerCount: 6 }, true)
    const resp = enterMinorChoice(session)

    expect(resp.interaction.request.options?.map((option) => option.value) ?? [])
      .toContain('Major_Joinery2')
  })

  it('does not offer Furniture Stall as Joinery through a Minor Improvement action', () => {
    const session = setupMinorImprovement({
      playerCount: 2,
      enableFarmersOfTheMoor: true,
      allowIncompleteFarmersOfTheMoorMinorDeal: true,
    }, true)
    const resp = enterMinorChoice(session)

    expect(resp.interaction.request.options?.map((option) => option.value) ?? [])
      .not.toContain('Major_Moor_FurnitureStall')
  })

  it('offers Joinery once when D131 also injects the same candidate', () => {
    const session = setupMinorImprovement()
    const state = session.getState().state
    state.players[0]!.occupationPlayed.push('D131_CraftsmanshipPromoter')
    session.loadState(state)

    const resp = enterMinorChoice(session)
    const joineryOptions = resp.interaction.request.options
      ?.filter((option) => option.value === 'Major_Joinery') ?? []

    expect(joineryOptions).toHaveLength(1)
  })

  it.each([
    [{ types: ['minor'], trueAction: false }, undefined],
    [{ types: ['minor'], trueAction: false }, 'E152_BargainHunter'],
  ])('does not inject Joinery into an improvement flow that is not a Minor Improvement action', (actionContext, sourceCard) => {
    const session = setupMinorImprovement()
    const state = session.getState().state
    const extras = session.withCtx(() => collectComputeChoiceCandidates(
      state,
      state.players[0]!,
      'improvement',
      actionContext,
      sourceCard, session.actionHooks,
    ))

    expect(extras.map((option) => option.value)).not.toContain('Major_Joinery')
  })

  it('trade-applied listener marks the Harvest round on Major_Joinery sourceId', () => {
    const session = new GameSession(42)
    stabilizeRandomHands(session.state.players)
    const state = session.getState().state
    state.players = state.players.slice(0, 2)
    state.roundPhase = 'harvest'
    const player = state.players[0]!
    player.occupationPlayed.push(CARD_ID)
    session.loadState(state)

    expect(readCardExtraData<number>(player, CARD_ID, 'usedJoineryRound')).toBeUndefined()
    session.withCtx(() => dispatchTradeAppliedListener(
      state,
      player,
      { from: { wood: 1 }, to: { food: 2 }, sourceId: 'Major_Joinery' },
      1,
      undefined,
      [],
      undefined,
      session.actionHooks,
    ))
    expect(readCardExtraData<number>(player, CARD_ID, 'usedJoineryRound')).toBe(state.round)
  })

  it.each([
    ['Major_Fireplace1'],
    ['Major_Moor_FurnitureStall'],
    ['Major_JoineryDeluxe'],
  ])('trade-applied listener ignores sources without Joinery identity: %s', (sourceId) => {
    const session = new GameSession(42)
    stabilizeRandomHands(session.state.players)
    const state = session.getState().state
    state.players = state.players.slice(0, 2)
    state.roundPhase = 'harvest'
    const player = state.players[0]!
    player.occupationPlayed.push(CARD_ID)
    session.loadState(state)

    session.withCtx(() => dispatchTradeAppliedListener(
      state,
      player,
      { from: { wood: 1 }, to: { food: 2 }, sourceId },
      1,
      undefined,
      [],
      undefined,
      session.actionHooks,
    ))
    expect(readCardExtraData<number>(player, CARD_ID, 'usedJoineryRound')).toBeUndefined()
  })

  it('trade-applied listener accepts the six-player Joinery copy', () => {
    const session = new GameSession(42)
    stabilizeRandomHands(session.state.players)
    const state = session.getState().state
    state.players = state.players.slice(0, 2)
    state.roundPhase = 'harvest'
    const player = state.players[0]!
    player.occupationPlayed.push(CARD_ID)
    session.loadState(state)

    session.withCtx(() => dispatchTradeAppliedListener(
      state,
      player,
      { from: { wood: 1 }, to: { food: 2 }, sourceId: 'Major_Joinery2' },
      1,
      undefined,
      [],
      undefined,
      session.actionHooks,
    ))
    expect(readCardExtraData<number>(player, CARD_ID, 'usedJoineryRound')).toBe(state.round)
  })

  it('declining Joinery leaves its wood and does not arm Plow Builder', () => {
    const session = setupHarvest()
    const offered = session.performRoundEnd()
    expect(offered.interaction.sourceCard).toBe('Major_Joinery')
    const response = session.resolveChoice(0, '__skip__')
    expect(response.ok).toBe(true)
    expect(response.state.players[0]!.resources.wood).toBe(1)
    expect(readCardExtraData<number>(response.state.players[0]!, CARD_ID, 'usedJoineryRound')).toBeUndefined()
    expect(response.interaction.anytimeActions.map((action) => action.id)).not.toContain('E91-plow-builder-anytime')
  })

})

describe('E091 Plow Builder parity', () => {
  const CARD_ID = 'E091_PlowBuilder'

  const JOINERY = 'Major_Joinery'

  const FILLER = '__test_placeholder__'

  const options = (response: SessionResponse) => response.interaction.stateId === 'wait'
    ? response.interaction.request.options ?? []
    : []

  const setup = ({
    played = true, joineryAvailable = true, harvest = false, food = 20,
  }: {
    played?: boolean
    joineryAvailable?: boolean
    harvest?: boolean
    food?: number
  } = {}) => {
    const session = new GameSession(6091, undefined, { playerCount: 2 })
    stabilizeRandomHands(session.state.players)
    const state = session.getState().state
    state.currentPlayerIndex = 0
    state.round = harvest ? 4 : 3
    state.roundPhase = 'work'
    state.actionSpaces.forEach((space) => { space.takenBy = [] })
    state.players.forEach((player, index) => {
      setActiveWorkerCount(player, harvest ? (index === 0 ? 1 : 0) : 2)
      setWorkersAtHome(state, player, harvest ? 0 : 2)
      player.minorHand = [FILLER]
      player.occupationHand = [FILLER]
      player.minorPlayed = []
      player.occupationPlayed = []
      player.improvements = []
      player.cardStates = {}
      Object.assign(player.resources, {
        wood: 0, clay: 0, reed: 0, stone: 0, food: harvest ? 10 : 20,
        grain: 0, vegetable: 0, sheep: 0, boar: 0, cattle: 0, begging: 0,
      })
      if (harvest) markAllWorkersUsed(state, player)
    })
    const owner = state.players[0]!
    owner.occupationHand = played ? [FILLER] : [CARD_ID]
    owner.occupationPlayed = played ? [CARD_ID] : []
    owner.resources = {
      ...owner.resources, wood: harvest ? 1 : 2, stone: harvest ? 0 : 2, food,
    }
    owner.minorHand = ['B007_Wage']
    if (harvest) owner.improvements = [JOINERY]
    if (!joineryAvailable) {
      state.availableMajorImprovements = state.availableMajorImprovements
        .filter((cardId) => cardId !== JOINERY)
      state.players[1]!.improvements.push(JOINERY)
    }
    session.loadState(state)
    return session
  }

  it('E091 S6: the harvest plow may be declined after using Joinery', () => {
    const session = setup({ harvest: true, food: 5 })
    let response = session.performRoundEnd()
    const useJoinery = response.interaction.request.options.find((option) => option.value !== '__skip__')!
    response = session.resolveChoice(0, useJoinery.value)
    expect(response.ok).toBe(true)

    expect(response.interaction.anytimeActions.map((action) => action.id))
      .toContain('E91-plow-builder-anytime')
    expect(response.state.players[0]!.resources.food).toBe(7)
    if (response.interaction.stateId === 'wait'
      && options(response).some((option) => option.value === '__skip__')) {
      response = session.resolveChoice(response.interaction.playerIndex, '__skip__')
    }

    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.resources.food).toBe(5)
    expect(response.state.players[0]!.fields).toHaveLength(0)
  })
})

describe('ae-negative-44-cards', () => {
  const { sessions, save, ok, make, finish, choose, anytime, end, joineryMenu } = audit44Cards
  afterEach(() => sessions.splice(0).forEach(s => s.dispose()))
  it('E091 N1 actual Minor Improvement buys Joinery for two wood two stone while card in hand cannot unlock it', () => { const s = make('E091_PlowBuilder', st => { st.players[0]!.minorHand = ['B007_Wage', 'B004_WoodPile']; Object.assign(st.players[0]!.resources, { wood: 2, stone: 2 }) }), p = joineryMenu(s), r = finish(s, choose(s, p, 'Major_Joinery'), false); assert.ok(r.state.players[0]!.improvements.includes('Major_Joinery')); assert.equal(r.state.players[0]!.resources.wood, 0); assert.equal(r.state.players[0]!.resources.stone, 0); const c = make('E091_PlowBuilder', st => { st.players[0]!.minorHand = ['B007_Wage', 'B004_WoodPile']; Object.assign(st.players[0]!.resources, { wood: 2, stone: 2 }) }, false), cp = joineryMenu(c); assert.ok(cp.interaction.stateId === 'wait' && cp.interaction.request.kind === 'choice'); assert.equal(cp.interaction.request.options.some(o => o.value === 'Major_Joinery'), false); const rejected = assertRejectedUnchanged(c, () => c.resolveChoice(0, 'Major_Joinery')), cr = finish(c, choose(c, cp, 'B007_Wage'), false); assert.ok(cr.state.players[1]!.minorHand.includes('B007_Wage')); assert.equal(cr.state.players[0]!.resources.food, 102); save('E091-N1', { p, r, cp, rejected, cr }) })
  it('E091 N4 a full farm leaves the harvest plow unoffered after Joinery is used', () => { const s = make('E091_PlowBuilder', st => { const p = st.players[0]!; p.improvements = ['Major_Joinery']; p.resources.wood = 1; p.resources.food = 5; p.fields = [0, 1, 2].flatMap(row => [0, 1, 2, 3, 4].map(col => ({ row, col }))).filter(t => !p.roomTiles.some(r => r.row === t.row && r.col === t.col)).map(t => ({ ...t, stacks: [] })) }, true, 4); let p = end(s); const seen: string[] = []; for (let n = 0; n < 12 && p.interaction.stateId === 'wait' && p.state.round === 4; n++) { seen.push(...p.interaction.anytimeActions.map(a => a.id)); const i = p.interaction; assert.ok(i.request.kind === 'choice' || i.request.kind === 'select-trigger', JSON.stringify(i)); const o = i.request.options.find(o => o.value !== '__skip__' && o.value !== '__pass__'); assert.ok(o); p = ok(s.resolveChoice(i.playerIndex, o.value)) } seen.push(...p.interaction.anytimeActions.map(a => a.id)); const owner = p.state.players[0]!; assert.equal(owner.resources.wood, 0); assert.equal(owner.cardStates.E091_PlowBuilder?.extraData?.usedJoineryRound, 4); assert.equal(owner.cardStates.E091_PlowBuilder?.extraData?.plowedRound, undefined); assert.equal(seen.includes('E91-plow-builder-anytime'), false); assert.equal(owner.fields.length, 13); assert.equal(p.state.round, 5) })
  it('E091 N2 real harvest Joinery exchange unlocks exactly one one-food plow for that harvest', () => { const s = make('E091_PlowBuilder', st => { st.players[0]!.improvements = ['Major_Joinery']; st.players[0]!.resources.wood = 1; st.players[0]!.resources.food = 5 }, true, 4); let p = end(s); for (let n = 0; n < 12 && p.state.players[0]!.resources.wood === 1; n++) { const i = p.interaction; assert.ok(i.stateId === 'wait' && (i.request.kind === 'choice' || i.request.kind === 'select-trigger'), JSON.stringify(i)); const o = i.request.options.find(o => o.value !== '__skip__' && o.value !== '__pass__'); assert.ok(o); p = ok(s.resolveChoice(i.playerIndex, o.value)) } assert.equal(p.state.roundPhase, 'harvest'); assert.equal(p.state.players[0]!.resources.wood, 0); assert.equal(p.state.players[0]!.resources.food, 7); const a = anytime(s, 'E091_PlowBuilder'); assert.ok(a.interaction.stateId === 'wait' && a.interaction.request.kind === 'farm-select' && a.interaction.request.farm.farmType === 'plow'); const r = ok(s.commitSelectionChoice(0, { tile: a.interaction.request.farm.selectableTiles[0]! })); assert.equal(a.state.players[0]!.resources.food, 6); assert.equal(r.state.players[0]!.resources.food, 2); assert.equal(r.state.players[0]!.fields.length, 1); assert.equal(r.interaction.anytimeActions.some(a => JSON.stringify(a).includes('E091_PlowBuilder')), false); const settled = finish(s, r, false); assert.deepEqual([settled.state.players[0]!.cardStates.E091_PlowBuilder?.extraData?.usedJoineryRound, settled.state.players[0]!.cardStates.E091_PlowBuilder?.extraData?.plowedRound], [4, 4]); save('E091-N2', { p, a, r, settled }) })
})

describe('E091 Joinery on a card-granted Minor Improvement action', () => {
  const sessions: GameSession[] = []
  afterEach(() => sessions.splice(0).forEach((session) => session.dispose()))

  const setupGrant = () => {
    const session = createWorkSession({
      seed: 9405,
      configure: (state) => {
        state.round = 5
        state.currentPlayerIndex = 0
        state.players.forEach((player) => {
          setWorkersAtHome(state, player, 2)
          Object.assign(player, {
            minorHand: ['__test_placeholder__'], occupationHand: ['__test_placeholder__'],
            minorPlayed: [], occupationPlayed: [], improvements: [], cardStates: {},
          })
          Object.assign(player.resources, {
            wood: 0, clay: 0, reed: 0, stone: 0, food: 10, grain: 0, vegetable: 0, sheep: 0, boar: 0, cattle: 0,
          })
        })
        const owner = state.players[0]!
        owner.occupationPlayed = [CARD_ID, 'E109_BraidMaker']
        owner.occupationHand = ['A096_TaskArtisan']
        Object.assign(owner.resources, { wood: 2, stone: 2, reed: 1 })
      },
    })
    sessions.push(session)
    return session
  }

  const values = (response: SessionResponse) => response.interaction.stateId === 'wait'
    ? (response.interaction.request.options ?? []).map((option) => option.value)
    : []

  const driveToMajors = (session: GameSession, response: SessionResponse) => {
    for (let step = 0; step < 12 && response.ok && response.interaction.stateId === 'wait'
      && !values(response).some((value) => value.startsWith('Major_')); step += 1) {
      const next = values(response).find((value) => value === 'A096_TaskArtisan')
        ?? values(response).find((value) => !value.startsWith('__'))
      if (!next) break
      response = session.resolveChoice(response.interaction.playerIndex, next)
    }
    return response
  }

  it('E091 S1: the Minor Improvement action granted by A096_TaskArtisan offers Joinery', () => {
    const session = setupGrant()
    const response = driveToMajors(session, session.takeAction(0, 'lessons'))
    expect(response.state.players[0]!.occupationPlayed).toContain('A096_TaskArtisan')
    expect(values(response).filter((value) => value.startsWith('Major_')).sort()).toEqual(['Major_Basket', 'Major_Joinery'])
    const built = session.resolveChoice(0, 'Major_Joinery')
    expect(built.ok, built.error).toBe(true)
    expect(built.state.players[0]!.improvements).toContain('Major_Joinery')
  })

  it('E091 S2: Meeting Place offers Joinery as before', () => {
    const session = setupGrant()
    const response = driveToMajors(session, session.takeAction(0, 'meeting-place'))
    expect(values(response).filter((value) => value.startsWith('Major_')).sort()).toEqual(['Major_Basket', 'Major_Joinery'])
  })
})
