import { describe, it, expect } from 'vitest'
import { collectAction } from '../collect'
import type { DraftGameEvent, EventSink } from '../../../contract/events'
import type { ActionMutationContext, ActionSpace, PlayerState, GameState } from '../../../contract/types'

type TestContext = ActionMutationContext & { capturedEvents: DraftGameEvent[] }

const makeEventSink = (capturedEvents: DraftGameEvent[]): EventSink => ({
  emit: (event) => {
    capturedEvents.push(event)
  },
  emitMany: (events) => {
    capturedEvents.push(...events)
  },
})

const makeCtx = (actionContext?: Record<string, unknown>): TestContext => {
  const capturedEvents: DraftGameEvent[] = []
  const space: ActionSpace = {
    id: 'wood-cutter',
    nameKey: '', descriptionKey: '',
    roundAvailable: 1, gainPerRound: { wood: 3 },
    resources: { wood: 5, clay: 0, reed: 0, stone: 0, food: 0, grain: 0, vegetable: 0, sheep: 0, boar: 0, cattle: 0 },
  } as ActionSpace
  const player: PlayerState = {
    id: 'p1',
    resources: { wood: 0, clay: 0, reed: 0, stone: 0, food: 0, grain: 0, vegetable: 0, sheep: 0, boar: 0, cattle: 0 },
  } as unknown as PlayerState
  const state: GameState = { players: [player], workPhaseResources: {}, actionSpaces: [space] } as unknown as GameState
  return { state, player, space, actionContext, eventSink: makeEventSink(capturedEvents), capturedEvents } as unknown as TestContext
}

describe('collect.execute', () => {
  it('collects selected resource types from one named action space', () => {
    const ctx = makeCtx({
      targetSpaceId: 'wood-cutter',
      resourceTypes: ['wood', 'clay', 'reed', 'stone'],
    })
    ctx.space.resources = { ...ctx.space.resources, wood: 2, clay: 3, food: 4 }

    const result = collectAction.execute(ctx)

    expect(result).toMatchObject({ type: 'ok', resourcesGained: { wood: 2, clay: 3 } })
    expect(ctx.player.resources).toMatchObject({ wood: 2, clay: 3, food: 0 })
    expect(ctx.space.resources).toMatchObject({ wood: 0, clay: 0, food: 4 })
    expect(ctx.capturedEvents).toEqual([expect.objectContaining({
      type: 'resource.moved',
      resources: { wood: 2, clay: 3 },
      from: { kind: 'actionSpace', spaceId: 'wood-cutter' },
    })])
    expect(ctx.player.stats.resourcesFromBoard).toMatchObject({ wood: 2, clay: 3 })
  })

  it('checks the whole exact take again at execution after a valid preview', () => {
    const resources = { wood: 2, sheep: 1 }
    const ctx = makeCtx({ targetSpaceId: 'wood-cutter', resources })
    ctx.space.resources.sheep = 1
    expect(collectAction.previewEffect?.(ctx)).toEqual({ kind: 'resourceExchange', resourcesGained: resources })
    ctx.space.resources.sheep = 0
    expect(collectAction.execute(ctx)).toEqual({ type: 'fail', errorKey: 'log.collectNotEnough' })
    expect(ctx.player.resources.wood).toBe(0)
    expect(ctx.space.resources.wood).toBe(5)
    expect(ctx.capturedEvents).toEqual([])
  })

  it.each([{}, { wood: 0 }, { stone: 1.5 }, { wood: 1, invalid: 1 }, { wood: -2 }, null])(
    'rejects a malformed quantity map (%j)', resources => {
      const ctx = makeCtx({ targetSpaceId: 'wood-cutter', resources })
      expect(collectAction.execute(ctx)).toEqual({ type: 'fail', errorKey: 'log.collectInvalidPartial' })
      expect(ctx.space.resources.wood).toBe(5)
      expect(ctx.capturedEvents).toEqual([])
    },
  )

  it('rejects an invalid resource-type list without draining the space', () => {
    const ctx = makeCtx({ targetSpaceId: 'wood-cutter', resourceTypes: ['wood', 'unknown'] })

    expect(collectAction.execute(ctx)).toEqual({
      type: 'fail',
      errorKey: 'log.collectInvalidPartial',
    })
    expect(ctx.space.resources.wood).toBe(5)
    expect(ctx.player.resources.wood).toBe(0)
  })

  it('default: drains all resources from space', () => {
    const ctx = makeCtx()
    const result = collectAction.execute(ctx)
    expect(result.type).toBe('ok')
    if (result.type === 'ok') {
      expect(result.resourcesGained).toEqual({ wood: 5 })
      expect(ctx.space.resources.wood).toBe(0)
      expect(ctx.player.resources.wood).toBe(5)
    }
  })

  it('partial-take: takes exactly requested resource and amount', () => {
    const ctx = makeCtx({ targetSpaceId: 'wood-cutter', resource: 'wood', amount: 1 })
    const result = collectAction.execute(ctx)
    expect(result.type).toBe('ok')
    if (result.type === 'ok') {
      expect(result.resourcesGained).toEqual({ wood: 1 })
      expect(ctx.space.resources.wood).toBe(4)
      expect(ctx.player.resources.wood).toBe(1)
    }
  })

  it('partial-take: emits resource.moved from action space to player', () => {
    const ctx = makeCtx({ targetSpaceId: 'wood-cutter', resource: 'wood', amount: 2 })
    const result = collectAction.execute(ctx)
    expect(result.type).toBe('ok')
    expect(ctx.capturedEvents).toEqual([
      {
        type: 'resource.moved',
        resources: { wood: 2 },
        from: { kind: 'actionSpace', spaceId: 'wood-cutter' },
        to: { kind: 'player', playerId: 'p1' },
        reason: 'collect',
      },
    ])
  })

  it('partial-take: fails when space has insufficient resource', () => {
    const ctx = makeCtx({ targetSpaceId: 'wood-cutter', resource: 'stone', amount: 1 })
    const result = collectAction.execute(ctx)
    expect(result.type).toBe('fail')
  })

  it('partial-take: returns resourcesGained for the requested resource (so E33 listener can read reed)', () => {
    const ctx = makeCtx({ targetSpaceId: 'wood-cutter', resource: 'reed', amount: 1 })
    ctx.space.resources.reed = 2
    ctx.space.resources.wood = 0
    const result = collectAction.execute(ctx)
    expect(result.type).toBe('ok')
    if (result.type === 'ok') {
      expect(result.resourcesGained).toEqual({ reed: 1 })
    }
  })

  it('partial-take: fails when hinted targetSpaceId cannot be resolved (no silent fallback)', () => {
    const ctx = makeCtx({ targetSpaceId: 'nonexistent-space', resource: 'wood', amount: 1 })
    const result = collectAction.execute(ctx)
    expect(result.type).toBe('fail')
    expect(ctx.space.resources.wood).toBe(5)
  })

  it.each([
    ['missing amount', { targetSpaceId: 'wood-cutter', resource: 'wood' }],
    ['zero amount', { targetSpaceId: 'wood-cutter', resource: 'wood', amount: 0 }],
    ['missing resource', { targetSpaceId: 'wood-cutter', amount: 1 }],
  ])('partial-take: fails on incomplete payload (%s)', (_name, actionContext) => {
    const ctx = makeCtx(actionContext)
    const result = collectAction.execute(ctx)
    expect(result.type).toBe('fail')
    if (result.type === 'fail') {
      expect(result.errorKey).toBe('log.collectInvalidPartial')
    }
    expect(ctx.space.resources.wood).toBe(5)
    expect(ctx.player.resources.wood).toBe(0)
  })
})

describe('collect source and quantity contract', () => {
  it.each([
    { hints: {}, gained: { reed: 3, food: 2 } },
    { hints: { resource: 'reed', amount: 2 }, gained: { reed: 2 } },
    { hints: { resources: { reed: 2, food: 1 } }, gained: { reed: 2, food: 1 } },
    { hints: { resourceTypes: ['reed', 'clay'] }, gained: { reed: 3 } },
  ])('checks, previews and transfers the same goods from another space for $hints', ({ hints, gained }) => {
    const ctx = makeCtx({ targetSpaceId: 'reed-bank', ...hints })
    const target = { ...ctx.space, id: 'reed-bank', resources: { ...ctx.space.resources, wood: 0, reed: 3, food: 2 } }
    ctx.state.actionSpaces.push(target)
    expect(collectAction.canBeExecutedByPlayer(ctx.state, ctx.player, ctx)).toBe(true)
    expect(collectAction.previewEffect?.(ctx)).toEqual({ kind: 'resourceExchange', resourcesGained: gained })
    expect(collectAction.execute(ctx)).toEqual({ type: 'ok', resourcesGained: gained })
    expect(ctx.space.resources.wood).toBe(5)
    expect(target.resources).toMatchObject({ reed: 3 - gained.reed, food: 2 - (gained.food ?? 0) })
    expect(ctx.capturedEvents).toMatchObject([{ resources: gained, from: { kind: 'actionSpace', spaceId: 'reed-bank' } }])
  })

  it.each([
    { targetSpaceId: 'unknown' },
    { targetSpaceId: null },
    { targetSpaceId: '' },
    { resourceTypes: ['food'] },
    { resourceTypes: [] },
    { resourceTypes: ['wood'], amount: 1, resource: 'wood' },
    { resourceTypes: ['wood'], resources: { wood: 1 } },
    { resource: 'wood', amount: 1, resources: { wood: 1 } },
    { resource: 'wood', amount: 1.5 },
    { resource: 'wood' },
    { amount: 1 },
    { resource: 'wood', amount: 6 },
    { resources: { wood: 2, clay: 1 } },
  ])('rejects %j before any preview or transfer from the stocked host', hints => {
    const ctx = makeCtx(hints)
    expect(collectAction.canBeExecutedByPlayer(ctx.state, ctx.player, ctx)).toBe(false)
    expect(collectAction.previewEffect?.(ctx)).toBeUndefined()
    expect(collectAction.execute(ctx).type).toBe('fail')
    expect(ctx.space.resources.wood).toBe(5)
    expect(ctx.player.resources.wood).toBe(0)
    expect(ctx.capturedEvents).toEqual([])
  })

  it('allows an exact amount on the current space without an explicit source', () => {
    const ctx = makeCtx({ resource: 'wood', amount: 1 })
    expect(collectAction.execute(ctx)).toEqual({ type: 'ok', resourcesGained: { wood: 1 } })
    expect(ctx.space.resources.wood).toBe(4)
  })

  it('keeps the space ID and selected types in the static collection description', () => {
    const ctx = makeCtx({ targetSpaceId: 'wood-cutter', resourceTypes: ['wood', 'clay'] })
    expect(collectAction.previewEffect?.({ ...ctx, previewMode: 'base' })).toEqual({
      kind: 'collection', spaceId: 'wood-cutter', spaceNameKey: '', resourceTypes: ['wood', 'clay'],
    })
  })
})

describe('collect after the space was emptied during the use', () => {
  const useStarted = (playerId: string) => ({ type: 'actionSpace.useStarted', spaceId: 'wood-cutter', actorPlayerId: playerId })
  const taken = (playerId: string) => ({
    type: 'resource.moved', reason: 'collect', resources: { wood: 1 },
    from: { kind: 'actionSpace', spaceId: 'wood-cutter' }, to: { kind: 'player', playerId },
  })
  const movedTo = (from: string, to: string) => ({
    type: 'resource.moved', reason: 'cardEffect', resources: { wood: 1 },
    from: { kind: 'actionSpace', spaceId: from }, to: { kind: 'actionSpace', spaceId: to },
  })
  const useBody = { sourceLocation: { kind: 'actionSpace', spaceId: 'wood-cutter' }, targetSpaceId: 'wood-cutter' }
  const emptied = (events: readonly object[], committed: readonly object[] = [], actionContext: Record<string, unknown> = useBody) => {
    const ctx = makeCtx(actionContext)
    ctx.space.resources.wood = 0
    ctx.state.events = committed as GameState['events']
    return Object.assign(ctx, { completedTransactionEvents: events as GameState['events'] })
  }
  const doable = (ctx: TestContext) => collectAction.canBeExecutedByPlayer(ctx.state, ctx.player, {
    actionHooks: undefined, space: ctx.space, actionContext: ctx.actionContext, completedTransactionEvents: ctx.completedTransactionEvents,
  })

  it.each([
    ['another player took the goods', taken('p2')],
    ['the user took the goods', taken('p1')],
    ['a card moved the goods to another space', movedTo('wood-cutter', 'grove')],
  ])('runs and takes nothing when %s after the use started', (_name, removal) => {
    const ctx = emptied([removal], [useStarted('p1')])
    expect(doable(ctx)).toBe(true)
    expect(collectAction.originalActionCondition?.(ctx)).toBe(true)
    expect(collectAction.execute(ctx)).toEqual({ type: 'ok', resourcesGained: {} })
    expect(ctx.capturedEvents).toEqual([])
    expect(ctx.player.resources.wood).toBe(0)
  })

  it.each([
    ['a use that started without goods', [], [useStarted('p1')]],
    ['a take before the current use started', [taken('p2'), useStarted('p1')], [useStarted('p1')]],
    ['a take during another player\'s use', [taken('p2')], [useStarted('p2')]],
    ['a move from another space', [movedTo('grove', 'clay-pit')], [useStarted('p1')]],
  ])('stays unavailable after %s', (_name, events, committed) => {
    const ctx = emptied(events, committed)
    expect(doable(ctx)).toBe(false)
    expect(collectAction.execute(ctx)).toEqual({ type: 'fail', errorKey: 'log.collectNotEnough' })
  })

  it('keeps a partial take from the emptied space unavailable', () => {
    const ctx = emptied([taken('p2')], [useStarted('p1')], { ...useBody, resource: 'wood', amount: 1 })
    expect(doable(ctx)).toBe(false)
  })

  it('keeps a whole take outside the use of the emptied space unavailable', () => {
    const ctx = emptied([taken('p2')], [useStarted('p1')], { targetSpaceId: 'wood-cutter' })
    expect(doable(ctx)).toBe(false)
    expect(collectAction.execute(ctx)).toEqual({ type: 'fail', errorKey: 'log.collectNotEnough' })
  })
})
