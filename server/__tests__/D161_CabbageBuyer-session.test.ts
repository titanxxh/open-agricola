import { describe, expect, it, afterEach } from 'vitest'
import { GameSession } from '../game/authoritative-session'
import { stabilizeRandomHands } from './_helpers/stabilize-random-hands'
import { revealRoundSpaces } from './_helpers/session-fixtures'
import { setWorkersAtHome } from '../../shared/domain/player'
import { confirmPlayerSwitch } from './_helpers/pending-confirms'
import '../../shared/cards/A/A055_JunkRoom'
import '../../shared/cards/D/D013_Trowel'
import assert from 'node:assert/strict'
import * as audit57Phase from './_helpers/audit/ae-negative-57-phase'

const CARD_ID = 'D161_CabbageBuyer'

const setup = (options?: {
  ownerPlayerIndex?: number
  withCard?: boolean
  ownerFood?: number
  actorPlayerIndex?: number
}) => {
  const ownerIdx = options?.ownerPlayerIndex ?? 0
  const actorIdx = options?.actorPlayerIndex ?? 1
  const withCard = options?.withCard ?? true
  const ownerFood = options?.ownerFood ?? 10

  const session = new GameSession(42)
  stabilizeRandomHands(session.state.players)
  const state = session.getState().state
  state.players = state.players.slice(0, 2)
  state.currentPlayerIndex = actorIdx
  state.round = 6

  const owner = state.players[ownerIdx]!
  const actor = state.players[actorIdx]!

  if (withCard) {
    owner.occupationPlayed.push(CARD_ID)
    owner.playedCards = owner.playedCards ?? []
    owner.playedCards.push(`occupation:${CARD_ID}`)
  }
  owner.resources.food = ownerFood
  owner.resources.clay = 10
  owner.resources.reed = 10
  owner.resources.stone = 10
  owner.resources.wood = 10
  owner.houseType = 'wood'
  owner.rooms = 2
  setWorkersAtHome(state, owner, 2)

  actor.resources.food = 10
  actor.resources.clay = 10
  actor.resources.reed = 10
  actor.resources.stone = 10
  actor.resources.wood = 10
  actor.houseType = 'wood'
  actor.rooms = 2
  setWorkersAtHome(state, actor, 2)

  if (!state.availableMajorImprovements.includes('Major_Fireplace1')) {
    state.availableMajorImprovements.push('Major_Fireplace1')
  }
  revealRoundSpaces(state, 'house-redevelopment')

  session.loadState(state)
  return session
}

const driveRenovation = (session: GameSession, actorIdx: number) => {
  let resp = session.takeAction(actorIdx, 'house-redevelopment')
  if (!resp.ok) return { resp, renovationDone: false }

  let safety = 5
  while (resp.interaction.stateId === 'wait' && safety-- > 0) {
    const opts = resp.interaction.request.options ?? []
    const hasMatChoice = opts.some((o) => o.value === 'clay' || o.value === 'stone')
    if (hasMatChoice) {
      resp = session.resolveChoice(actorIdx, 'clay')
      break
    }
    const hasImprovementChoice = opts.some(
      (o) => o.value === '__skip__' || o.value.startsWith('Major_') || /^[A-Z]\d+_/.test(o.value),
    )
    if (hasImprovementChoice) break
    const first = opts[0]
    if (!first) break
    resp = session.resolveChoice(actorIdx, first.value)
  }

  return { resp, renovationDone: true }
}

const skipImprovement = (session: GameSession, actorIdx: number, resp: ReturnType<GameSession['takeAction']>) => {
  if (resp.interaction.stateId === 'wait') {
    const skipOpt = resp.interaction.request.options?.find((o) => o.value === '__skip__')
    if (skipOpt) {
      resp = session.resolveChoice(actorIdx, '__skip__')
    }
  }
  return resp
}

const enterImprovementChoice = (
  session: GameSession,
  actorIdx: number,
  resp: ReturnType<GameSession['takeAction']>,
) => {
  if (resp.interaction.stateId !== 'wait') return resp
  const enterOpt = resp.interaction.request.options?.find((o) => o.value !== '__skip__')
  if (!enterOpt) return resp
  return session.resolveChoice(actorIdx, enterOpt.value)
}

const buildMajor = (session: GameSession, actorIdx: number, resp: ReturnType<GameSession['takeAction']>, majorId: string) => {
  resp = enterImprovementChoice(session, actorIdx, resp)
  if (resp.interaction.stateId !== 'wait') return resp
  const opt = resp.interaction.request.options?.find((o) => o.value === majorId)
  if (!opt) return resp
  resp = session.resolveChoice(actorIdx, opt.value)
  let safety = 5
  while (resp.interaction.stateId === 'wait' && safety-- > 0) {
    const opts = resp.interaction.request.options ?? []
    const hasSkip = opts.some((o) => o.value === '__skip__')
    if (hasSkip && resp.interaction.playerIndex !== actorIdx) break
    const nonSkip = opts.find((o) => o.value !== '__skip__' && o.value !== 'cancel')
    if (!nonSkip) break
    resp = session.resolveChoice(actorIdx, nonSkip.value)
  }
  return resp
}

const buildMinor = (session: GameSession, actorIdx: number, resp: ReturnType<GameSession['takeAction']>, minorId: string) => {
  resp = enterImprovementChoice(session, actorIdx, resp)
  if (resp.interaction.stateId !== 'wait') return resp
  const opt = resp.interaction.request.options?.find((o) => o.value === minorId)
  if (!opt) return resp
  resp = session.resolveChoice(actorIdx, opt.value)
  let safety = 5
  while (resp.interaction.stateId === 'wait' && safety-- > 0) {
    const opts = resp.interaction.request.options ?? []
    const hasSkip = opts.some((o) => o.value === '__skip__')
    if (hasSkip && resp.interaction.playerIndex !== actorIdx) break
    const nonSkip = opts.find((o) => o.value !== '__skip__' && o.value !== 'cancel')
    if (!nonSkip) break
    resp = session.resolveChoice(actorIdx, nonSkip.value)
  }
  return resp
}

const walkPlayerSwitch = (session: GameSession, resp: ReturnType<GameSession['takeAction']>) => {
  let r = resp
  let safety = 5
  while (r.interaction.stateId === 'wait' && r.interaction.request.kind === 'confirm-player-switch' && safety-- > 0) {
    r = confirmPlayerSwitch(session)
  }
  return r
}

describe('D161_CabbageBuyer session', () => {
  it('T1: no improvement — offer appears with cost=3; accept gives vegetable and costs 3 food', () => {
    const session = setup()
    const ownerFoodBefore = session.getState().state.players[0]!.resources.food
    const ownerVegBefore = session.getState().state.players[0]!.resources.vegetable ?? 0

    let resp = driveRenovation(session, 1).resp

    resp = skipImprovement(session, 1, resp)

    resp = walkPlayerSwitch(session, resp)

    expect(resp.interaction.stateId).toBe('wait')
    expect(resp.interaction.stateId === 'wait' ? resp.interaction.playerIndex : -1).toBe(0)
    expect(resp.interaction.stateId === 'wait' ? resp.interaction.sourceCard : undefined).toBe(CARD_ID)

    const acceptOpt = resp.interaction.request.options?.find((o) => o.value !== '__skip__')
    expect(acceptOpt).toBeDefined()
    expect(acceptOpt?.effectPreview).toEqual({
      kind: 'resourceExchange',
      resourcesPaid: { food: 3 },
      resourcesGained: { vegetable: 1 },
    })
    resp = session.resolveChoice(0, acceptOpt!.value)

    walkPlayerSwitch(session, resp)

    const after = session.getState().state
    expect(after.players[0]!.resources.food).toBe(ownerFoodBefore - 3)
    expect(after.players[0]!.resources.vegetable).toBe(ownerVegBefore + 1)
  })

  it('T2: major improvement built during house-redevelopment — offer costs 1 food', () => {
    const session = setup()
    const ownerFoodBefore = session.getState().state.players[0]!.resources.food
    const ownerVegBefore = session.getState().state.players[0]!.resources.vegetable ?? 0

    let resp = driveRenovation(session, 1).resp
    resp = buildMajor(session, 1, resp, 'Major_Fireplace1')

    resp = walkPlayerSwitch(session, resp)

    expect(resp.interaction.stateId).toBe('wait')
    expect(resp.interaction.playerIndex).toBe(0)

    const acceptOpt = resp.interaction.request.options?.find((o) => o.value !== '__skip__')
    expect(acceptOpt).toBeDefined()
    resp = session.resolveChoice(0, acceptOpt!.value)

    walkPlayerSwitch(session, resp)

    const after = session.getState().state
    expect(after.players[0]!.resources.food).toBe(ownerFoodBefore - 1)
    expect(after.players[0]!.resources.vegetable).toBe(ownerVegBefore + 1)
  })

  it('T3: minor improvement built during house-redevelopment — offer costs 2 food', () => {
    const session = setup()
    const state = session.getState().state
    state.players[1]!.minorHand = ['A055_JunkRoom']
    session.loadState(state)

    const ownerFoodBefore = session.getState().state.players[0]!.resources.food
    const ownerVegBefore = session.getState().state.players[0]!.resources.vegetable ?? 0

    let resp = driveRenovation(session, 1).resp
    resp = buildMinor(session, 1, resp, 'A055_JunkRoom')
    resp = walkPlayerSwitch(session, resp)

    expect(resp.interaction.stateId).toBe('wait')
    expect(resp.interaction.playerIndex).toBe(0)

    const acceptOpt = resp.interaction.request.options?.find((o) => o.value !== '__skip__')
    expect(acceptOpt).toBeDefined()
    resp = session.resolveChoice(0, acceptOpt!.value)

    walkPlayerSwitch(session, resp)

    const after = session.getState().state
    expect(after.players[0]!.resources.food).toBe(ownerFoodBefore - 2)
    expect(after.players[0]!.resources.vegetable).toBe(ownerVegBefore + 1)
  })

  it('T4: owner (p0) takes house-redevelopment — self-trigger fires, cost=3', () => {
    const session = setup({ ownerPlayerIndex: 0, actorPlayerIndex: 0 })

    const ownerFoodBefore = session.getState().state.players[0]!.resources.food
    const ownerVegBefore = session.getState().state.players[0]!.resources.vegetable ?? 0

    let resp = driveRenovation(session, 0).resp

    resp = skipImprovement(session, 0, resp)
    resp = walkPlayerSwitch(session, resp)

    expect(resp.interaction.stateId).toBe('wait')
    expect(resp.interaction.playerIndex).toBe(0)

    const acceptOpt = resp.interaction.request.options?.find((o) => o.value !== '__skip__')
    expect(acceptOpt).toBeDefined()
    resp = session.resolveChoice(0, acceptOpt!.value)

    walkPlayerSwitch(session, resp)

    const after = session.getState().state
    expect(after.players[0]!.resources.food).toBe(ownerFoodBefore - 3)
    expect(after.players[0]!.resources.vegetable).toBe(ownerVegBefore + 1)
  })

  it('T5: farm-redevelopment action triggers D161 offer after renovation', () => {
    const session = setup()
    const state = session.getState().state
    state.round = 10
    const farmRedevIdx = state.roundActionOrder.indexOf('farm-redevelopment')
    if (farmRedevIdx === -1) {
      const nullIdx = state.roundActionOrder.indexOf(null)
      if (nullIdx !== -1) state.roundActionOrder[nullIdx] = 'farm-redevelopment'
    }
    const farmRedevSpace = state.actionSpaces.find((s) => s.id === 'farm-redevelopment')
    expect(farmRedevSpace).toBeDefined()
    state.currentPlayerIndex = 1
    revealRoundSpaces(state, 'farm-redevelopment')
    session.loadState(state)

    let resp = session.takeAction(1, 'farm-redevelopment')
    expect(resp.ok).toBe(true)

    let safety = 15
    while (
      resp.interaction.stateId === 'wait' &&
      safety-- > 0
    ) {
      if (resp.interaction.playerIndex === 0 && resp.interaction.sourceCard === CARD_ID) break
      if (resp.interaction.request.kind === 'confirm-player-switch') {
        resp = confirmPlayerSwitch(session)
        continue
      }
      const opts = resp.interaction.request.options ?? []
      const skipOpt = opts.find((o) => o.value === '__skip__')
      if (skipOpt) {
        resp = session.resolveChoice(resp.interaction.playerIndex, '__skip__')
      } else {
        const first = opts[0]
        if (!first) break
        resp = session.resolveChoice(resp.interaction.playerIndex, first.value)
      }
    }

    expect(resp.interaction.stateId).toBe('wait')
    expect(resp.interaction.playerIndex).toBe(0)
    expect(resp.interaction.sourceCard).toBe(CARD_ID)
  })

  it('T6: owner has 0 food — no D161 offer presented', () => {
    const session = setup({ ownerFood: 0 })

    let resp = driveRenovation(session, 1).resp
    resp = skipImprovement(session, 1, resp)

    let safety = 5
    while (resp.interaction.stateId === 'wait' && resp.interaction.request.kind === 'confirm-player-switch' && safety-- > 0) {
      resp = confirmPlayerSwitch(session)
    }

    if (resp.interaction.stateId === 'wait' && resp.interaction.request.kind === 'choice') {
      expect(resp.interaction.playerIndex).not.toBe(0)
    }

    const after = session.getState().state
    expect(after.players[0]!.resources.food).toBe(0)
    expect(after.players[0]!.resources.vegetable ?? 0).toBe(0)
  })

  it('T7: owner declines the D161 offer — resources unchanged', () => {
    const session = setup()
    const ownerFoodBefore = session.getState().state.players[0]!.resources.food
    const ownerVegBefore = session.getState().state.players[0]!.resources.vegetable ?? 0

    let resp = driveRenovation(session, 1).resp
    resp = skipImprovement(session, 1, resp)

    resp = walkPlayerSwitch(session, resp)

    expect(resp.interaction.stateId).toBe('wait')
    expect(resp.interaction.playerIndex).toBe(0)

    resp = session.resolveChoice(0, '__skip__')
    walkPlayerSwitch(session, resp)

    const after = session.getState().state
    expect(after.players[0]!.resources.food).toBe(ownerFoodBefore)
    expect(after.players[0]!.resources.vegetable).toBe(ownerVegBefore)
  })

  it('T8: D161 not in occupationPlayed — no offer triggered', () => {
    const session = setup({ withCard: false })

    let resp = driveRenovation(session, 1).resp
    resp = skipImprovement(session, 1, resp)

    let safety = 5
    while (resp.interaction.stateId === 'wait' && resp.interaction.request.kind === 'confirm-player-switch' && safety-- > 0) {
      resp = confirmPlayerSwitch(session)
    }

    if (resp.interaction.stateId === 'wait' && resp.interaction.request.kind === 'choice') {
      expect(resp.interaction.playerIndex).not.toBe(0)
    }

    const after = session.getState().state
    expect(after.players[0]!.resources.vegetable ?? 0).toBe(0)
  })

  it('T9: anytime renovation without worker placement still presents the D161 offer', () => {
    const session = new GameSession(42)
    stabilizeRandomHands(session.state.players)
    const state = session.getState().state
    state.players = state.players.slice(0, 2)
    state.currentPlayerIndex = 0

    const player = state.players[0]!
    player.minorPlayed.push('D013_Trowel')
    player.occupationPlayed.push(CARD_ID)
    player.playedCards = player.playedCards ?? []
    player.playedCards.push(`occupation:${CARD_ID}`)
    player.resources.food = 10
    player.resources.reed = 10
    player.resources.stone = 10
    player.houseType = 'wood'
    player.rooms = 2
    session.loadState(state)

    const resp = session.takeAnytimeAction(0, 'D13-trowel-anytime')

    expect(resp.ok).toBe(true)
    expect(resp.interaction.stateId).toBe('wait')
    expect(resp.interaction.stateId === 'wait' ? resp.interaction.playerIndex : -1).toBe(0)
    expect(resp.interaction.stateId === 'wait' ? resp.interaction.sourceCard : undefined).toBe(CARD_ID)
    const acceptOpt = resp.interaction.stateId === 'wait'
      ? resp.interaction.request.options?.find((o) => o.value !== '__skip__')
      : undefined
    expect(acceptOpt?.effectPreview).toEqual({
      kind: 'resourceExchange',
      resourcesPaid: { food: 3 },
      resourcesGained: { vegetable: 1 },
    })
  })
})

describe('ae-negative-57-phase', () => {
  const { sessions, ok, save, finish, choose, renovation, cabbage } = audit57Phase
  afterEach(() => sessions.splice(0).forEach(session => session.dispose()))
  it('D161 N1 real owner or opponent renovation followed by no minor or major improvement buys one vegetable for three two or one food', () => {
    for (const actor of [0, 1]) for (const [improvement, cost] of [['none', 3], ['minor', 2], ['major', 1]] as const) {
      const session = cabbage(actor), result = renovation(session, actor, improvement)
      assert.equal(result.response.state.players[0]!.resources.food, 10 - cost); assert.equal(result.response.state.players[0]!.resources.vegetable, 1); assert.equal(result.response.state.players[actor]!.houseType, 'clay'); assert.equal(result.response.state.players[0]!.cardStates.D161_CabbageBuyer?.extraData?.inFlight, undefined)
      save(`D161-N1-${actor}-${improvement}`, result)
    }
  })
  it('D161 N2 optional decline insufficient food and card only in hand never pay or grant vegetable after actual renovation', () => {
    for (const [mode, food] of [['decline', 3], ['insufficient', 2], ['hand', 3]] as const) {
      const session = cabbage(1, food, mode !== 'hand'), result = renovation(session, 1, 'none', mode !== 'decline')
      assert.equal(result.response.state.players[0]!.resources.food, food); assert.equal(result.response.state.players[0]!.resources.vegetable, 0); assert.equal(result.response.state.players[1]!.houseType, 'clay')
      save(`D161-N2-${mode}`, result)
    }
  })
  it('D161 N3 an unrelated major improvement without renovation does not offer a vegetable or leave an in-flight tracker', () => {
    const session = cabbage(), pending = ok(session.takeAction(0, 'major-improvement')), response = finish(session, choose(session, pending, option => option.value === 'Major_Fireplace1')), track = response.state.players[0]!.cardStates.D161_CabbageBuyer?.extraData?.inFlight
    assert.equal(response.state.players[0]!.resources.vegetable, 0); assert.equal(response.state.players[0]!.resources.food, 10); assert.ok(track === undefined || track === null); assert.ok(response.state.players[0]!.improvements.includes('Major_Fireplace1'))
    save('D161-N3', { pending, response })
  })
})
