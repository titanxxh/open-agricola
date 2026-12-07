import { beforeEach, describe, expect, it } from 'vitest'
import { ActionRegistry } from '../registry'
import { CardRegistry } from '../../cards/registry'
import { setActiveCardRegistry } from '../../cards/active-registry'
import { EngineTree } from '../tree'
import { Engine } from '../engine'
import { HookDispatcher } from '../dispatcher'
import { LogStore } from '../log-store'
import { ActionNode } from '../nodes'
import { ActionHookRegistry } from '../../actions/hooks'
import { mkActionSpace } from '../../cards/__tests__/fixtures'
import type { GameState, PlayerState } from '../../contract/types'

const actionHooks = new ActionHookRegistry()


beforeEach(() => {
  actionHooks.clear()
  setActiveCardRegistry(new CardRegistry())
})

describe('optional node active', () => {
  it('should not return blocked when active is true', () => {
    const optionalNode = new ActionNode('action-minor', 'test-minor')
    optionalNode.optional = true
    optionalNode.optionalActive = true
    optionalNode.optionalPromptKey = 'ui.interactionOptionalAction'
    const tree = new EngineTree(optionalNode)
    const registry = new ActionRegistry()
    registry.register({
      id: 'test-minor',
      nameKey: 'test',
      descriptionKey: 'test',
      roundAvailable: 1,
      gainPerRound: {},
      canBeExecutedByPlayer: () => true,
      execute: () => ({ type: 'ok' }),
    })
    const hooks = new HookDispatcher(actionHooks)
    const log = new LogStore()
    const engine = new Engine({ tree, registry, hooks, log })

    const step = engine.proceed({
      state: {
        round: 1,
        currentPlayerIndex: 0,
        players: [],
        actionSpaces: [],
        log: [],
        roundActionOrder: [],
        gameSeed: 1,
        availableMajorImprovements: [],
        futureMeeples: [],
        pendingFutureMeeples: [],
        gameOver: false,
      } as unknown as GameState,
      player: {
        id: 'p1',
        name: 'P1',
        color: 'red',
        resources: {
          wood: 0, clay: 0, reed: 0, stone: 0, food: 0,
          grain: 0, vegetable: 0, sheep: 0, boar: 0, cattle: 0, begging: 0,
        },
        rooms: 2,
        houseType: 'wood',
        fields: [],
        fences: 0,
        roomTiles: [],
        stableTiles: [],
        improvements: [],
        minorHand: [],
        minorPlayed: [],
        occupationHand: [],
        occupationPlayed: [],houseAnimals: {},
        stableAnimals: {},
        pastures: [],
        fenceSegments: [],
        majorEffects: { wellRounds: 0 },
        startPlayer: false,
        activeModifiers: [],
        cardStates: {},
      } as unknown as PlayerState,
      space: mkActionSpace({ id: 'noop' }),
    })
    expect(step.type).not.toBe('blocked')
  })
})
