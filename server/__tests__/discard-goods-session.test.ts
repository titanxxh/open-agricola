import { afterEach, describe, expect, it } from 'vitest'
import type { GameState, Resource } from '../../shared/contract/types'
import { requireActiveCardRegistry } from '../../shared/cards/active-registry'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { captureStateWithHistory } from '../../shared/session/history-streams'
import { GameSession, type SessionResponse } from '../game/authoritative-session'
import { createWorkSession as createFixtureWorkSession } from './_helpers/session-fixtures'
import { withManualReactionOrder } from './_helpers/trigger-select'
import { discardGoodsAction } from '../../shared/actions/effects/discard-goods'

const createWorkSession = (options: Parameters<typeof createFixtureWorkSession>[0] = {}) =>
  createFixtureWorkSession(withManualReactionOrder(options))
import { assertRejectedUnchanged } from './_helpers/session-assertions'
import '../../shared/cards/C/C125_Nightworker'
import '../../shared/cards/E/E124_MayorCandidate'

const sessions: GameSession[] = []
afterEach(() => { sessions.splice(0).forEach((session) => session.dispose()) })

const supply = (resources: Partial<Resource>) => resources

function sessionFor(configure: (state: GameState) => void = () => {}) {
  const session = createWorkSession({
    seed: 1465,
    configure(state) {
      for (const player of state.players) {
        player.minorHand = ['__test_placeholder__']
        player.occupationHand = ['__test_placeholder__']
        player.minorPlayed = []
        player.occupationPlayed = []
        player.improvements = []
        player.fields = []
        Object.assign(player.resources, {
          wood: 0, clay: 0, reed: 0, stone: 0, grain: 0, vegetable: 0,
          food: 0, sheep: 2, boar: 1, cattle: 1, begging: 1,
        })
      }
      configure(state)
    },
  })
  sessions.push(session)
  return session
}

function discardAction(response: SessionResponse) {
  return response.interaction.anytimeActions.find((action) => action.id === 'discard-goods')
}

function rejectDiscardUnchanged(session: GameSession, command: () => SessionResponse) {
  const checkpoint = session.createCommandCheckpoint()
  const frozenCheckpoint = JSON.stringify(checkpoint)
  const rejected = assertRejectedUnchanged(session, command)
  expect(session.createCommandCheckpoint()).toEqual(checkpoint)
  expect(JSON.stringify(session.createCommandCheckpoint())).toBe(frozenCheckpoint)
  return rejected
}

function quantityRequest(response: SessionResponse) {
  expect(response.ok, response.error).toBe(true)
  expect(response.interaction.stateId).toBe('wait')
  if (response.interaction.stateId !== 'wait') throw new Error('expected a waiting interaction')
  expect(response.interaction.request.kind).toBe('resource-quantity-select')
  if (response.interaction.request.kind !== 'resource-quantity-select') throw new Error('expected quantity select')
  return response.interaction.request
}

describe('discard goods to the general supply', () => {
  it('offers supply goods and returns the chosen amounts to the supply', () => {
    const session = sessionFor((state) => {
      const player = state.players[0]!
      Object.assign(player.resources, { wood: 3, clay: 1, reed: 0, stone: 2, grain: 4, vegetable: 1, food: 5 })
      player.fields = [{ row: 2, col: 2, stacks: [{ kind: 'grain', remaining: 3 }] }]
    })
    const before = session.getState()
    const fences = JSON.stringify(before.state.players[0]!.fenceSegments)
    const workers = before.state.players[0]!.workers.map((worker) => worker.id)
    expect(discardAction(before)?.labelKey).toBe('actions.discard-goods.name')

    const pending = session.takeAnytimeAction(0, 'discard-goods')
    const request = quantityRequest(pending)
    expect(request.availableByResource).toEqual({ wood: 3, clay: 1, stone: 2, grain: 4, vegetable: 1, food: 5 })
    expect(request.promptKey).toBe('ui.interactionDiscardGoods')
    expect(request.requireAtLeastOne).toBe(true)
    expect(request.anytimeWindow).toEqual({ allowed: false })

    for (const resourceCounts of [{ wood: 4 }, { sheep: 1, wood: 1 }, {}]) {
      for (let attempt = 0; attempt < 2; attempt++) {
        rejectDiscardUnchanged(session, () => session.commitSelectionChoice(0, { resourceCounts }))
      }
    }

    const discarded = session.commitSelectionChoice(0, { resourceCounts: { wood: 2, grain: 4, food: 1 } })
    expect(discarded.ok, discarded.error).toBe(true)
    expect(discarded.state.players[0]!.resources).toMatchObject({
      wood: 1, clay: 1, reed: 0, stone: 2, grain: 0, vegetable: 1, food: 4,
      sheep: 2, boar: 1, cattle: 1, begging: 1,
    })
    expect(discarded.state.players[0]!.fields).toEqual([{ row: 2, col: 2, stacks: [{ kind: 'grain', remaining: 3 }] }])
    expect(JSON.stringify(discarded.state.players[0]!.fenceSegments)).toBe(fences)
    expect(discarded.state.players[0]!.workers.map((worker) => worker.id)).toEqual(workers)
    expect(discarded.state.events).toContainEqual(expect.objectContaining({
      type: 'resource.moved',
      resources: { wood: 2, grain: 4, food: 1 },
      from: { kind: 'player', playerId: discarded.state.players[0]!.id },
      to: { kind: 'supply' },
      reason: 'discard',
    }))
    expect(discarded.state.log.some((entry) => entry.key === 'log.discardGoods')).toBe(true)

    const undone = session.undoStep()
    expect(undone.ok, undone.error).toBe(true)
    expect(undone.state.players[0]!.resources.wood).toBe(3)
    expect(undone.state.players[0]!.resources.grain).toBe(4)
    expect(undone.state.players[0]!.resources.food).toBe(5)
  })

  it('hides the action when the supply has no discardable goods', () => {
    const session = sessionFor()
    expect(discardAction(session.getState())).toBeUndefined()
    for (let attempt = 0; attempt < 2; attempt++) {
      rejectDiscardUnchanged(session, () => session.takeAnytimeAction(0, 'discard-goods'))
    }
    expect(session.takeAction(0, 'day-laborer').ok).toBe(true)
  })

  it('refuses another player discarding on your turn', () => {
    const session = sessionFor((state) => {
      state.players[0]!.resources.wood = 1
      state.players[1]!.resources.clay = 1
    })
    for (let attempt = 0; attempt < 2; attempt++) {
      rejectDiscardUnchanged(session, () => session.takeAnytimeAction(1, 'discard-goods'))
    }
    expect(session.takeAnytimeAction(0, 'discard-goods').ok).toBe(true)
    const discarded = session.commitSelectionChoice(0, { resourceCounts: { wood: 1 } })
    expect(discarded.ok, discarded.error).toBe(true)
    expect(discarded.state.players[0]!.resources.wood).toBe(0)
    expect(discarded.state.players[1]!.resources.clay).toBe(1)
  })

  it.each(['recipe', 'count'] as const)('preserves the grain needed by the pending bake %s choice', (stage) => {
    const session = sessionFor((state) => {
      state.round = 4
      for (const player of state.players) {
        Object.assign(player.resources, { sheep: 0, boar: 0, cattle: 0, begging: 0 })
      }
      const player = state.players[0]!
      player.improvements = stage === 'recipe' ? ['Major_Fireplace1', 'Major_CookingHearth1'] : ['Major_Fireplace1']
      Object.assign(player.resources, { grain: 2, food: 5 })
    })
    let pending = session.takeAction(0, 'grain-utilization')
    expect(pending.ok, pending.error).toBe(true)
    expect(pending.interaction).toMatchObject({
      stateId: 'wait', playerIndex: 0,
      promptKey: stage === 'count' ? 'ui.interactionBakeBreadCount' : 'ui.interactionBakeBreadChoice',
    })
    expect(discardAction(pending)).toBeUndefined()
    const before = structuredClone({ state: captureStateWithHistory(pending.state), interaction: pending.interaction, scores: pending.scores })
    for (let attempt = 0; attempt < 2; attempt++) {
      rejectDiscardUnchanged(session, () => session.takeAnytimeAction(0, 'discard-goods'))
    }

    if (stage === 'recipe') {
      pending = session.resolveChoice(0, 'Major_Fireplace1')
      expect(pending.ok, pending.error).toBe(true)
    }
    const baked = session.resolveChoice(0, 'count-Major_Fireplace1-2')
    expect(baked.ok, baked.error).toBe(true)
    expect(baked.state.players[0]!.resources).toMatchObject({ grain: 0, food: 9 })
    expect(baked.state.events).toContainEqual(expect.objectContaining({
      type: 'resource.exchanged', exchangeSource: 'Major_Fireplace1', paid: { grain: 2 }, gained: { food: 4 },
    }))
    expect(baked.state.log).toContainEqual(expect.objectContaining({
      key: 'log.bakeBread', params: expect.objectContaining({ count: 2, food: 4 }),
    }))
    const previousScore = before.scores?.[0]
    if (!previousScore) throw new Error('expected the pending bake score')
    expect(baked.scores?.[0]?.total).toBe(previousScore.total - 2)
    expect(baked.interaction).toMatchObject({ stateId: 'wait', request: { kind: 'confirm-next-player' } })
  })

  it('keeps wood and stone when Mayor Candidate forbids discarding them', () => {
    const session = sessionFor((state) => {
      const player = state.players[0]!
      player.occupationPlayed = ['E124_MayorCandidate']
      Object.assign(player.resources, supply({ wood: 2, clay: 3, reed: 0, stone: 4, food: 1 }))
    })
    const pending = session.takeAnytimeAction(0, 'discard-goods')
    const request = quantityRequest(pending)
    expect(request.availableByResource).toEqual({ clay: 3, food: 1 })

    for (let attempt = 0; attempt < 2; attempt++) {
      rejectDiscardUnchanged(session, () => session.commitSelectionChoice(0, { resourceCounts: { wood: 1 } }))
    }

    const clay = session.commitSelectionChoice(0, { resourceCounts: { clay: 2 } })
    expect(clay.ok, clay.error).toBe(true)
    expect(clay.state.players[0]!.resources).toMatchObject({ wood: 2, stone: 4, clay: 1, food: 1 })
  })

  it('lets Nightworker place after the last wood is discarded before work', () => {
    const session = sessionFor((state) => {
      state.round = 5
      const player = state.players[0]!
      player.occupationPlayed = ['C125_Nightworker']
      Object.assign(player.resources, supply({ wood: 1, clay: 1, reed: 1, stone: 1, food: 4, sheep: 0, boar: 0, cattle: 0, begging: 0 }))
      for (const occupant of state.players) {
        Object.assign(occupant.resources, { sheep: 0, boar: 0, cattle: 0, begging: 0 })
        markAllWorkersUsed(state, occupant)
      }
      const forest = state.actionSpaces.find((space) => space.id === 'forest')
      if (!forest) throw new Error('missing forest')
      forest.resources.wood = 2
      forest.takenBy = []
    })

    let response = session.performRoundEnd()
    expect(response.ok, response.error).toBe(true)
    expect(response.interaction.stateId).toBe('wait')
    if (response.interaction.stateId !== 'wait') throw new Error('expected the discard offer')
    expect(response.interaction.request.kind).toBe('choice')
    if (response.interaction.request.kind !== 'choice') throw new Error('expected a choice')
    const discard = response.interaction.request.options.find((option) => option.labelKey === 'actions.discard-goods.name' && option.value !== '__skip__')
    expect(discard).toBeDefined()
    response = session.resolveChoice(response.interaction.playerIndex, discard!.value)
    const request = quantityRequest(response)
    expect(request.availableByResource.wood).toBeGreaterThan(0)
    response = session.commitSelectionChoice(response.interaction.stateId === 'wait' ? response.interaction.playerIndex : 0, { resourceCounts: { wood: 1 } })
    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.resources.wood).toBe(0)

    const placed = acceptNightworker(session, response)
    expect(placed.state.actionSpaces.find((space) => space.id === 'forest')!.takenBy).toEqual([
      expect.objectContaining({ playerId: placed.state.players[0]!.id }),
    ])
    expect(placed.state.players[0]!.resources.wood).toBeGreaterThan(0)
  })

  it('does not execute mutating before-work effects while probing discard eligibility', () => {
    const cardId = 'TEST_DiscardProbeMutation'
    const session = sessionFor((state) => {
      state.round = 5
      state.players[0]!.occupationPlayed = [cardId, 'C125_Nightworker']
      Object.assign(state.players[0]!.resources, { wood: 1, clay: 1, reed: 1, stone: 1, food: 4 })
      for (const player of state.players) {
        Object.assign(player.resources, { sheep: 0, boar: 0, cattle: 0, begging: 0 })
        markAllWorkersUsed(state, player)
      }
    })
    session.withCtx(() => requireActiveCardRegistry('discard eligibility preview').setEffect({
      id: cardId,
      onBeforeWork: (_state, player) => { player.resources.food += 1 },
    }))

    let response = session.performRoundEnd()
    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.resources.food).toBe(4)
    if (response.interaction.stateId !== 'wait' || response.interaction.request.kind !== 'select-trigger') {
      throw new Error(`expected before-work activations, got ${JSON.stringify(response.interaction)}`)
    }
    const activation = response.interaction.request.options.find((option) => option.sourceCard === cardId)
    expect(activation).toBeDefined()
    response = session.resolveChoice(response.interaction.playerIndex, activation!.value)
    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.resources.food).toBe(5)
    expect(session.getState().state.players[0]!.resources.food).toBe(5)
  })

  it('offers discard for a before-work effect that mutates without returning a flow', () => {
    const cardId = 'TEST_DiscardEnablesMutation'
    const session = sessionFor((state) => {
      state.round = 5
      state.players[0]!.occupationPlayed = [cardId]
      Object.assign(state.players[0]!.resources, { wood: 1, food: 4 })
      for (const player of state.players) {
        Object.assign(player.resources, { sheep: 0, boar: 0, cattle: 0, begging: 0 })
        markAllWorkersUsed(state, player)
      }
    })
    session.withCtx(() => requireActiveCardRegistry('discard enables mutating effect').setEffect({
      id: cardId,
      onBeforeWork: (_state, player) => {
        if (player.resources.wood === 0) player.resources.food += 1
      },
    }))

    let response = session.performRoundEnd()
    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.resources.food).toBe(4)
    if (response.interaction.stateId !== 'wait' || response.interaction.request.kind !== 'choice') {
      throw new Error(`expected discard offer, got ${JSON.stringify(response.interaction)}`)
    }
    const discard = response.interaction.request.options.find((option) => option.labelKey === 'actions.discard-goods.name')
    expect(discard).toBeDefined()
    response = session.resolveChoice(response.interaction.playerIndex, discard!.value)
    quantityRequest(response)
    response = session.commitSelectionChoice(0, { resourceCounts: { wood: 1 } })
    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.resources).toMatchObject({ wood: 0, food: 5 })
    expect(response.state.events).toContainEqual(expect.objectContaining({
      type: 'resource.moved', reason: 'discard', resources: { wood: 1 },
    }))
    expect(response.state.log).toContainEqual(expect.objectContaining({ key: 'log.discardGoods' }))
  })

  it('does not offer to discard a committed building resource before work', () => {
    const cardId = 'TEST_CommittedBeforeWorkWood'
    const session = sessionFor((state) => {
      state.round = 5
      state.players[0]!.occupationPlayed = [cardId]
      Object.assign(state.players[0]!.resources, { wood: 2, food: 4 })
      for (const player of state.players) {
        Object.assign(player.resources, { sheep: 0, boar: 0, cattle: 0, begging: 0 })
        markAllWorkersUsed(state, player)
      }
    })
    session.withCtx(() => requireActiveCardRegistry('committed before-work wood').setEffect({
      id: cardId,
      computeResourceCommitments: (_state, owner) => [{ playerId: owner.id, resources: { wood: 1 } }],
      onBeforeWork: (_state, player) => player.resources.wood === 0
        ? { type: 'leaf', actionId: 'gain', params: { food: 1 } } : undefined,
    }))
    const response = session.performRoundEnd()
    expect(response.ok, response.error).toBe(true)
    expect(response.interaction.stateId).toBe('idle')
    expect(response.state.players[0]!.resources).toMatchObject({ wood: 2, food: 4 })
    const pending = session.takeAnytimeAction(0, 'discard-goods')
    expect(quantityRequest(pending).availableByResource.wood).toBe(1)
    rejectDiscardUnchanged(session, () => session.commitSelectionChoice(0, { resourceCounts: { wood: 2 } }))
    const discarded = session.commitSelectionChoice(0, { resourceCounts: { wood: 1 } })
    expect(discarded.ok, discarded.error).toBe(true)
    expect(discarded.state.players[0]!.resources).toMatchObject({ wood: 1, food: 4 })
  })

  it('offers discard before work when the only current Nightworker space is blocked', () => {
    const session = sessionFor((state) => {
      state.round = 5
      const player = state.players[0]!
      player.occupationPlayed = ['C125_Nightworker']
      Object.assign(player.resources, supply({
        wood: 0, clay: 1, reed: 1, stone: 1, food: 4, sheep: 0, boar: 0, cattle: 0, begging: 0,
      }))
      for (const occupant of state.players) {
        Object.assign(occupant.resources, { sheep: 0, boar: 0, cattle: 0, begging: 0 })
        markAllWorkersUsed(state, occupant)
      }
    })
    const block = { playerId: session.state.players[1]!.id, workerId: '1', sourceSpaceId: 'copse' }
    session.state.players[0]!.minorPlayed.push('TEST_BlockWoodSpaces')
    session.withCtx(() => requireActiveCardRegistry('discard blocked nightworker space').setEffect({
      id: 'TEST_BlockWoodSpaces',
      onEndPreparation: (state) => {
        for (const space of state.actionSpaces) {
          if ((space.gainPerRound.wood ?? 0) <= 0) continue
          space.resources.wood = Math.max(space.resources.wood ?? 0, 3)
          space.blockedBy = [block]
        }
        const clayPit = state.actionSpaces.find((space) => space.id === 'clay-pit')
        if (clayPit) {
          clayPit.resources.clay = Math.max(clayPit.resources.clay ?? 0, 2)
          clayPit.blockedBy = []
        }
      },
    }))
    let response = session.performRoundEnd()
    expect(response.ok, response.error).toBe(true)
    expect(response.interaction.stateId).toBe('wait')
    if (response.interaction.stateId !== 'wait' || response.interaction.request.kind !== 'choice') {
      throw new Error(`expected discard offer, got ${JSON.stringify(response.interaction)}`)
    }
    const discard = response.interaction.request.options.find((option) => option.labelKey === 'actions.discard-goods.name')
    expect(discard, JSON.stringify(response.interaction.request)).toBeDefined()
    response = session.resolveChoice(response.interaction.playerIndex, discard!.value)
    response = session.commitSelectionChoice(response.interaction.stateId === 'wait' ? response.interaction.playerIndex : 0, {
      resourceCounts: { clay: 1 },
    })
    expect(response.ok, response.error).toBe(true)
    const placed = acceptNightworker(session, response, 'clay-pit')
    expect(placed.state.actionSpaces.find((space) => space.id === 'clay-pit')!.takenBy).toEqual([
      expect.objectContaining({ playerId: placed.state.players[0]!.id }),
    ])
    expect(placed.state.actionSpaces.find((space) => space.id === 'forest')!.takenBy).toEqual([])
  })

  it('does not let Nightworker take a resource that is still in supply', () => {
    const session = sessionFor((state) => {
      state.round = 5
      const player = state.players[0]!
      player.occupationPlayed = ['C125_Nightworker']
      Object.assign(player.resources, supply({ wood: 1, clay: 1, reed: 1, stone: 1, food: 4, sheep: 0, boar: 0, cattle: 0, begging: 0 }))
      for (const occupant of state.players) {
        Object.assign(occupant.resources, { sheep: 0, boar: 0, cattle: 0, begging: 0 })
        markAllWorkersUsed(state, occupant)
      }
    })
    let response = session.performRoundEnd()
    expect(response.interaction.stateId).toBe('wait')
    if (response.interaction.stateId !== 'wait' || response.interaction.request.kind !== 'choice') {
      throw new Error(`expected discard offer, got ${JSON.stringify(response.interaction)}`)
    }
    response = session.resolveChoice(response.interaction.playerIndex, '__skip__')
    expect(JSON.stringify(response.interaction)).not.toContain('C125_Nightworker')
    expect(response.state.actionSpaces.find((space) => space.id === 'forest')!.takenBy).toEqual([])
    expect(response.state.players[0]!.resources.wood).toBeGreaterThan(0)
  })
})

function acceptNightworker(session: GameSession, response: SessionResponse, spaceId = 'forest'): SessionResponse {
  let current = response
  for (let step = 0; step < 8; step += 1) {
    const taken = current.state.actionSpaces.find((space) => space.id === spaceId)?.takenBy.length ?? 0
    if (taken > 0) return current
    if (current.interaction.stateId !== 'wait') break
    const interaction = current.interaction
    if (interaction.request.kind === 'confirm-player-switch') {
      current = session.resolveChoice(interaction.request.fromPlayerIndex, 'confirm')
      continue
    }
    if (interaction.request.kind !== 'choice' && interaction.request.kind !== 'select-trigger') break
    const target = interaction.request.options.find((option) => option.value === spaceId)
    if (target) return session.resolveChoice(interaction.playerIndex, target.value)
    const nightworker = interaction.request.options.find((option) =>
      option.value !== '__skip__' && option.value !== '__pass__' && (
        option.sourceCard === 'C125_Nightworker' || interaction.sourceCard === 'C125_Nightworker'
      ))
    expect(nightworker, JSON.stringify(interaction)).toBeDefined()
    current = session.resolveChoice(interaction.playerIndex, nightworker!.value)
  }
  throw new Error(`Nightworker placement was not offered: ${JSON.stringify(current.interaction)}`)
}

describe('discard-goods with a fixed amount from the leaf params', () => {
  const run = (session: GameSession, params: Record<string, unknown> | undefined) => session.withCtx(() => {
    const state = session.state
    const player = state.players[0]!
    const emitted: unknown[] = []
    const eventSink = { emit: (event: unknown) => { emitted.push(event); return event } } as never
    const canStart = discardGoodsAction.canBeExecutedByPlayer(state, player, { actionHooks: undefined, ...(params ? { params } : {}) })
    const result = canStart
      ? discardGoodsAction.execute({ state, player, params, eventSink } as never)
      : undefined
    return { canStart, result, emitted, resources: { ...player.resources } }
  })

  it('discards exactly the listed amount of any discardable good without a prompt', () => {
    const session = sessionFor((state) => Object.assign(state.players[0]!.resources, { clay: 3, food: 2 }))
    const outcome = run(session, { clay: 2, food: 1 })
    expect(outcome.canStart).toBe(true)
    expect(outcome.result).toEqual({ type: 'ok' })
    expect(outcome.resources).toMatchObject({ clay: 1, food: 1 })
    expect(outcome.emitted).toEqual([expect.objectContaining({
      type: 'resource.moved', reason: 'discard', resources: { clay: 2, food: 1 }, to: { kind: 'supply' },
    })])
  })

  it('cannot start when the supply lacks the listed amount', () => {
    const session = sessionFor((state) => { state.players[0]!.resources.clay = 1 })
    expect(run(session, { clay: 2 })).toMatchObject({ canStart: false, resources: { clay: 1 } })
  })

  it('cannot start when a played card forbids discarding the listed good', () => {
    const session = sessionFor((state) => {
      state.players[0]!.occupationPlayed = ['E124_MayorCandidate']
      Object.assign(state.players[0]!.resources, { wood: 2, clay: 2 })
    })
    expect(run(session, { wood: 1 })).toMatchObject({ canStart: false, resources: { wood: 2 } })
    expect(run(session, { clay: 1 })).toMatchObject({ canStart: true, resources: { clay: 1 } })
  })

  it('cannot start for a good that is not discardable from the supply', () => {
    const session = sessionFor()
    expect(run(session, { sheep: 1 }).canStart).toBe(false)
  })

  it('without params still opens the quantity prompt', () => {
    const session = sessionFor((state) => { state.players[0]!.resources.wood = 2 })
    const outcome = run(session, undefined)
    expect(outcome.canStart).toBe(true)
    expect(outcome.result).toMatchObject({ type: 'request', request: { kind: 'resource-quantity-select', availableByResource: { wood: 2 } } })
    expect(outcome.resources.wood).toBe(2)
    expect(outcome.emitted).toEqual([])
  })
})
