import { installOfficialCardRegistry } from '../../cards/__tests__/card-environment'

installOfficialCardRegistry()

import { afterEach, describe, expect, it } from 'vitest'
import { collectAction } from '../../actions/effects/collect'
import { placeFarmerAction } from '../../actions/effects/place-farmer'
import { ActionHookRegistry } from '../../actions/hooks'
import type { ActionSpace, Resource } from '../../contract/types'
import { setWorkersAtHome } from '../../domain/player'
import { createInitialPlayerStats } from '../../session/stats'
import { ActionNode } from '../nodes'
import { getActionEffectPreview } from '../engine-utils'
import {
  asActionSpace,
  makeEventTestEngine,
  makeEventTestPlayer,
  makeEventTestState,
} from './event-test-helpers'

const actionHooks = new ActionHookRegistry()


const resources = (values: Partial<Resource> = {}): Resource => ({
  wood: 0,
  clay: 0,
  reed: 0,
  stone: 0,
  food: 0,
  grain: 0,
  vegetable: 0,
  sheep: 0,
  boar: 0,
  cattle: 0,
  begging: 0,
  ...values,
})

const hostSpace = (): ActionSpace => ({
  id: 'place-farmer',
  nameKey: 'actions.place-farmer.name',
  descriptionKey: 'actions.place-farmer.description',
  roundAvailable: 1,
  gainPerRound: {},
  canBeExecutedByPlayer: () => true,
  execute: () => ({ type: 'ok' }),
  resources: resources(),
  takenBy: [],
})

describe('actionContext targetSpaceId execution', () => {
  afterEach(() => actionHooks.clear())

  it('uses selected place-farmer target as context.space for place-farmer after hooks', () => {
    const player = makeEventTestPlayer()
    player.stats = createInitialPlayerStats({ isFirstPlayer: false })
    const state = makeEventTestState()
    const host = hostSpace()
    host.id = 'vegetable-seeds'
    const forest = hostSpace()
    forest.id = 'forest'
    state.players = [player]
    state.actionSpaces = [host, forest]
    setWorkersAtHome(state, player, 1)
    let afterSpaceId: string | undefined

    actionHooks.register({
      id: 'target-space-after-place-farmer',
      actions: ['place-farmer'],
      phases: ['after'],
      handler: (context) => {
        afterSpaceId = context.space.id
      },
    })

    const { engine } = makeEventTestEngine([placeFarmerAction], new ActionNode('extra-place-farmer', 'place-farmer'), actionHooks
    )

    const prompt = engine.proceed({ state, player, space: host })
    expect(prompt.type).toBe('choice')
    const result = engine.resolveChoice('forest', { state, player, space: host })

    expect(result.type).toBe('flow')
    expect(forest.takenBy).toEqual([{ playerId: player.id, workerId: 'w1' }])
    expect(afterSpaceId).toBe('forest')
  })

  it('uses targetSpaceId as context.space for action execution and after hooks', () => {
    const player = makeEventTestPlayer()
    player.stats = createInitialPlayerStats({ isFirstPlayer: false })
    const state = makeEventTestState()
    const forest = {
      ...asActionSpace(collectAction),
      id: 'forest',
      gainPerRound: { wood: 3 },
      resources: resources({ wood: 3 }),
      takenBy: [{ playerId: player.id, workerId: '1' }],
    }
    const host = hostSpace()
    state.players = [player]
    state.actionSpaces = [host, forest]
    let afterSpaceId: string | undefined

    actionHooks.register({
      id: 'target-space-after-collect',
      actions: ['collect'],
      phases: ['after'],
      handler: (context) => {
        afterSpaceId = context.space.id
      },
    })

    const { engine } = makeEventTestEngine([collectAction], new ActionNode(
        'collect-from-target',
        'collect',
        undefined,
        undefined,
        undefined,
        undefined,
        { targetSpaceId: 'forest' },
      ), actionHooks
    )

    const result = engine.proceed({ state, player, space: host })

    expect(result.type).toBe('ok')
    expect(player.resources.wood).toBe(3)
    expect(forest.resources.wood).toBe(0)
    expect(afterSpaceId).toBe('forest')
  })

  it('discards a static quantity preview if the named source no longer has enough goods', () => {
    const state = makeEventTestState()
    const host = hostSpace()
    host.resources.wood = 6
    const forest = { ...hostSpace(), id: 'forest', resources: resources({ wood: 2 }) }
    state.actionSpaces = [host, forest]
    const node = new ActionNode('partial', 'collect')
    node.actionContext = { targetSpaceId: forest.id, resource: 'wood', amount: 2 }
    node.effectPreview = { kind: 'resourceExchange', resourcesGained: { wood: 2 } }
    const { registry } = makeEventTestEngine([collectAction], node, actionHooks)
    const context = { actionHooks, state, player: state.players[0]!, space: host }
    expect(getActionEffectPreview(node, registry, context)).toEqual(node.effectPreview)
    forest.resources.wood = 1
    expect(getActionEffectPreview(node, registry, context)).toBeUndefined()
  })

  it('uses targetSpaceId as context.space for computeReplace hooks', () => {
    const player = makeEventTestPlayer()
    player.stats = createInitialPlayerStats({ isFirstPlayer: false })
    const state = makeEventTestState()
    const forest = {
      ...asActionSpace(collectAction),
      id: 'forest',
      gainPerRound: { wood: 3 },
      resources: resources({ wood: 3 }),
      takenBy: [{ playerId: player.id, workerId: '1' }],
    }
    const host = hostSpace()
    state.players = [player]
    state.actionSpaces = [host, forest]
    let replaceSpaceId: string | undefined

    actionHooks.register({
      id: 'target-space-compute-replace-collect',
      actions: ['collect'],
      phases: ['computeReplace'],
      handler: (context) => {
        replaceSpaceId = context.space.id
      },
    })

    const { engine } = makeEventTestEngine([collectAction], new ActionNode(
        'collect-from-target',
        'collect',
        undefined,
        undefined,
        undefined,
        undefined,
        { targetSpaceId: 'forest' },
      ), actionHooks
    )

    const result = engine.proceed({ state, player, space: host })

    expect(result.type).toBe('ok')
    expect(replaceSpaceId).toBe('forest')
  })
})
