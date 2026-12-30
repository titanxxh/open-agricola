import { ActionHookRegistry } from '../../hooks'
import { beforeEach as beforeEachActionHooks } from 'vitest'

let actionHooks: ActionHookRegistry
beforeEachActionHooks(() => { actionHooks = new ActionHookRegistry() })
import { installOfficialCardRegistry } from '../../../cards/__tests__/card-environment'

installOfficialCardRegistry()

import { getFarmyardEdgeIds, getFarmyardTilePositions } from '../../../domain/farm'
import { Farmyard } from '../../../domain/farmyard'
import { createSyntheticActionSpace } from '../../../domain/space'
import { HookDispatcher } from '../../../engine/dispatcher'
import { describe, expect, it, vi } from 'vitest'
import { canStartFencing, fenceAction } from '../fencing'
import { CardRegistry } from '../../../cards/registry'
import { withActiveRegistry } from '../../../cards/active-registry'
import type {
  ActionExecutionContext,
  ActionAvailabilityContext,
  FarmTilePosition,
  FenceSegment,
  GameState,
  PlayerState,
} from '../../../contract/types'

const fakeState = { actionSpaces: [], players: [] } as unknown as GameState

const createPlayer = (overrides?: Partial<PlayerState>): PlayerState =>
  ({
    id: 'p1', name: 'P1', color: 'red',
    resources: {
      wood: 0, clay: 0, reed: 0, stone: 0, food: 0,
      grain: 0, vegetable: 0, sheep: 0, boar: 0, cattle: 0, begging: 0,
    },
    workers: [], rooms: 2, houseType: 'wood',
    fields: [], roomTiles: [], stableTiles: [],
    improvements: [], minorHand: [], minorPlayed: [],
    occupationHand: [], occupationPlayed: [],
    houseAnimals: {}, stableAnimals: {},
    pastures: [], fenceSegments: [],
    majorEffects: { wellRounds: 0 }, startPlayer: false,
    activeModifiers: [], cardStates: {},
    ...overrides,
  }) as unknown as PlayerState

const createOrdinaryFenceSegments = (
  count: number,
  source: FenceSegment['source'] = { kind: 'own', ownerPlayerId: 'p1' },
): FenceSegment[] =>
  Array.from({ length: count }, (_, index) => ({
    edge: getFarmyardEdgeIds(createPlayer())[index]!,
    type: 'fence',
    source,
  }))

const expectedFenceCandidates = (tiles: FarmTilePosition[]): string[][] => {
  const subsets: number[][] = []
  for (let mask = 1; mask < 2 ** tiles.length; mask += 1) {
    const selected = tiles.flatMap((_, index) => mask & (1 << index) ? [index] : [])
    const reached = new Set([selected[0]!])
    const queue = [selected[0]!]
    for (let cursor = 0; cursor < queue.length; cursor += 1) {
      const from = tiles[queue[cursor]!]!
      for (const index of selected) {
        const to = tiles[index]!
        if (!reached.has(index) && Math.abs(from.row - to.row) + Math.abs(from.col - to.col) === 1) {
          reached.add(index)
          queue.push(index)
        }
      }
    }
    if (reached.size === selected.length) subsets.push(selected)
  }
  subsets.sort((left, right) => {
    if (left.length !== right.length) return left.length - right.length
    for (let index = 0; index < left.length; index += 1) {
      if (left[index] !== right[index]) return left[index]! - right[index]!
    }
    return 0
  })
  return subsets.map(selected => {
    const edges = new Set<string>()
    for (const index of selected) {
      const { row, col } = tiles[index]!
      for (const edge of [`H-${row}-${col}`, `H-${row + 1}-${col}`, `V-${row}-${col}`, `V-${row}-${col + 1}`]) {
        if (!edges.delete(edge)) edges.add(edge)
      }
    }
    return [...edges].sort()
  })
}

const withDiscount = (wood: number, run: () => void, cards = 1, fromFences = 0) => {
  const registry = new CardRegistry()
  for (let card = 1; card <= cards; card += 1) {
    registry.registerListener({
      id: `test-fence-discount-${card}`,
      phases: ['computeCosts'],
      actions: ['fence'],
      fenceCostVariesBy: fromFences > 0 ? 'count' : 'nothing',
      handler: ({ params }) => ((params?.newFenceEdges as string[] | undefined)?.length ?? 0) >= fromFences ? { costs: { wood: -wood } } : undefined,
    })
  }
  withActiveRegistry(registry, run)
}

describe('canStartFencing', () => {
  it.each([0, 1, 0b010101, 0b011011, 0b111111])('preserves ordered connected candidates and affordability with open-tile mask %i', openMask => {
    const player = createPlayer({ roomTiles: [{ row: 2, col: 0 }, { row: 2, col: 1 }] })
    const available = [
      { row: 0, col: 0 }, { row: 0, col: 1 }, { row: 0, col: 2 },
      { row: 1, col: 0 }, { row: 1, col: 1 }, { row: 1, col: 2 },
    ].filter((_, index) => openMask & (1 << index))
    const matches = (left: FarmTilePosition, right: FarmTilePosition) => left.row === right.row && left.col === right.col
    player.fields = getFarmyardTilePositions(player)
      .filter(tile => !available.some(open => matches(tile, open)) && !player.roomTiles.some(room => matches(tile, room)))
      .map(tile => ({ ...tile, stacks: [] }))
    const expected = expectedFenceCandidates(available)
    const observed: string[][] = []
    player.resources.wood = 15
    const canBuildFence = vi.spyOn(Farmyard.prototype, 'canBuildFence').mockImplementation(({ edges }) => {
      observed.push(edges)
      return { ok: false }
    })
    expect(canStartFencing(actionHooks, fakeState, player)).toBe(false)
    expect(observed).toEqual(expected)
    canBuildFence.mockRestore()
    expect(canStartFencing(actionHooks, fakeState, player)).toBe(available.length > 0)
    player.resources.wood = 3
    expect(canStartFencing(actionHooks, fakeState, player)).toBe(false)
  })

  it.each([
    { discount: 0, wood: 3, startable: false },
    { discount: 0, wood: 4, startable: true },
    { discount: 2, wood: 1, startable: false },
    { discount: 2, wood: 2, startable: true },
    { discount: 4, wood: 0, startable: true },
  ])('counts a card discount of $discount once with $wood wood', ({ discount, wood, startable }) => {
    const player = createPlayer()
    player.resources.wood = wood
    withDiscount(discount, () => {
      expect(canStartFencing(actionHooks, fakeState, player)).toBe(startable)
      expect(new HookDispatcher(actionHooks).isOptionAffordable({
        actionHooks, state: fakeState, player, space: createSyntheticActionSpace('fencing'), actionId: 'fence',
      }, fenceAction)).toBe(startable)
    })
  })

  it.each([
    { cards: 1, discount: 4, wood: 2, startable: false },
    { cards: 1, discount: 4, wood: 3, startable: true },
    { cards: 2, discount: 2, wood: 2, startable: false },
    { cards: 2, discount: 2, wood: 3, startable: true },
  ])('divides two spaces when only the 7th fence brings a $discount-wood discount from $cards card(s), with $wood wood', ({ cards, discount, wood, startable }) => {
    const player = createPlayer({ roomTiles: [{ row: 2, col: 0 }, { row: 2, col: 1 }] })
    player.fields = getFarmyardTilePositions(player).filter(({ row, col }) => row === 1 || row === 0 && col > 1 || row === 2 && col > 1)
      .map((tile) => ({ ...tile, stacks: [] }))
    player.resources.wood = wood
    withDiscount(discount, () => expect(canStartFencing(actionHooks, fakeState, player)).toBe(startable), cards, 7)
  })

  it('prices each area on its own for a listener that does not declare its factor', () => {
    const player = createPlayer()
    const priced = vi.fn(() => undefined)
    const registry = new CardRegistry()
    registry.registerListener({ id: 'test-undeclared-fence-price', phases: ['computeCosts'], actions: ['fence'], handler: priced })
    withActiveRegistry(registry, () => {
      player.resources.wood = 3
      expect(canStartFencing(actionHooks, fakeState, player)).toBe(false)
      expect(priced.mock.calls.length).toBeLessThan(5_000)
      player.resources.wood = 4
      expect(canStartFencing(actionHooks, fakeState, player)).toBe(true)
    })
  })

  it('allows policy-driven free rebuild below the normal action minimum', () => {
    const player = createPlayer({
      fenceSegments: createOrdinaryFenceSegments(12),
    })
    expect(canStartFencing(actionHooks, fakeState, player)).toBe(false)
    expect(
      canStartFencing(actionHooks, fakeState, player, {
        fencePolicy: {
          segmentBounds: { fence: { min: 2 } },
          costPolicy: { fence: { wood: 0 } },
        },
      }),
    ).toBe(true)
  })

  it('rejects a total max that cannot enclose any area', () => {
    const player = createPlayer()

    expect(
      canStartFencing(actionHooks, fakeState, player, {
        fencePolicy: {
          segmentBounds: { total: { max: 3 } },
          costPolicy: { fence: { wood: 0 } },
        },
      }),
    ).toBe(false)
  })

  it('applies card discounts to nested fencePolicy costPolicy checks', () => {
    const player = createPlayer()
    const actionContext = {
      fencePolicy: {
        costPolicy: { fence: { wood: 1 } },
      },
    }
    expect(canStartFencing(actionHooks, fakeState, player, actionContext)).toBe(false)
    withDiscount(4, () => expect(canStartFencing(actionHooks, fakeState, player, actionContext)).toBe(true))
  })

  it('rejects insufficient supply when no existing fence can help close an area', () => {
    const player = createPlayer({
      supplyTokensConsumed: { fence: 13 },
    })

    expect(
      canStartFencing(actionHooks, fakeState, player, {
        fencePolicy: {
          segmentBounds: { total: { max: 3 } },
          costPolicy: { fence: { wood: 0 } },
        },
      }),
    ).toBe(false)
  })

  it('ignores flat segmentBounds and costPolicy actionContext fields', () => {
    const player = createPlayer({
      fenceSegments: [],
    })
    expect(
      canStartFencing(actionHooks, fakeState, player, {
        segmentBounds: { fence: { min: 2 } },
        costPolicy: { fence: { wood: 0 } },
      }),
    ).toBe(false)
  })

  it('canBeExecutedByPlayer forwards nested fencePolicy', () => {
    const player = createPlayer({
      fenceSegments: createOrdinaryFenceSegments(12),
    })
    expect(fenceAction.canBeExecutedByPlayer(fakeState, player, { actionHooks })).toBe(false)
    expect(
      fenceAction.canBeExecutedByPlayer(fakeState, player, {
        actionHooks,
        actionContext: {
          fencePolicy: {
            segmentBounds: { fence: { min: 2 } },
            costPolicy: { fence: { wood: 0 } },
          },
        },
      }),
    ).toBe(true)
  })

  it('costPreview.canExecute forwards nested fencePolicy', () => {
    const player = createPlayer({
      fenceSegments: createOrdinaryFenceSegments(12),
    })
    const context = {
      actionHooks,
      state: fakeState,
      player,
      actionContext: {
        fencePolicy: {
          segmentBounds: { fence: { min: 2 } },
          costPolicy: { fence: { wood: 0 } },
        },
      },
    } as ActionAvailabilityContext & { actionContext: Record<string, unknown> }
    expect(fenceAction.costPreview?.canExecute?.(context)).toBe(true)
  })

  it('rejects ownOnly policy when own ordinary supply is below the policy minimum', () => {
    const player = createPlayer({
      fenceSegments: [
        ...createOrdinaryFenceSegments(14),
        {
          edge: 'borrowed-edge',
          type: 'fence',
          source: { kind: 'borrowed', ownerPlayerId: 'p2' },
        },
      ],
    })
    expect(
      canStartFencing(actionHooks, fakeState, player, {
        fencePolicy: {
          sourcePolicy: 'ownOnly',
          segmentBounds: { fence: { min: 2 } },
          costPolicy: { fence: { wood: 0 } },
        },
      }),
    ).toBe(false)
  })

  it('allows a total-bound policy to start when palisades can cover missing ordinary fences', () => {
    const player = createPlayer({
      resources: {
        wood: 8, clay: 0, reed: 0, stone: 0, food: 0,
        grain: 0, vegetable: 0, sheep: 0, boar: 0, cattle: 0, begging: 0,
      },
      minorPlayed: ['B030_WoodPalisades'],
      supplyTokensConsumed: { fence: 12 },
    })
    expect(
      canStartFencing(actionHooks, fakeState, player, {
        fencePolicy: {
          sourcePolicy: 'ownOnly',
          segmentBounds: { total: { max: 6 } },
          costPolicy: { fence: { wood: 0 }, fixedWood: 2 },
        },
      }),
    ).toBe(true)
  })

  it('rejects a total-bound pasture policy when palisades cannot make a legal pasture', () => {
    const player = createPlayer({
      resources: {
        wood: 20, clay: 0, reed: 0, stone: 0, food: 0,
        grain: 0, vegetable: 0, sheep: 0, boar: 0, cattle: 0, begging: 0,
      },
      minorPlayed: ['B030_WoodPalisades'],
      supplyTokensConsumed: { fence: 13 },
    })
    expect(
      canStartFencing(actionHooks, fakeState, player, {
        fencePolicy: {
          sourcePolicy: 'ownOnly',
          segmentBounds: { total: { max: 6 } },
          costPolicy: { fence: { wood: 0 }, fixedWood: 2 },
          pastureBounds: {
            newPastures: { min: 1, max: 1 },
            changedPastures: { min: 1, max: 1 },
            newPastureSize: { min: 2, max: 2 },
          },
        },
      }),
    ).toBe(false)
  })

  it('does not charge farm redevelopment extra wood for a free fence policy', () => {
    const player = createPlayer()
    player.roomTiles = [{ row: 0, col: 0 }, { row: 1, col: 0 }]
    player.fields = [
      { row: 0, col: 1, stacks: [] }, { row: 0, col: 2, stacks: [] },
      { row: 0, col: 3, stacks: [] }, { row: 0, col: 4, stacks: [] },
      { row: 1, col: 1, stacks: [] }, { row: 1, col: 2, stacks: [] },
      { row: 1, col: 3, stacks: [] }, { row: 1, col: 4, stacks: [] },
      { row: 2, col: 0, stacks: [] }, { row: 2, col: 1, stacks: [] },
      { row: 2, col: 2, stacks: [] }, { row: 2, col: 3, stacks: [] },
    ]
    const state = { ...fakeState, players: [player] }
    const context = {
      actionHooks,
      state,
      player,
      space: { id: 'farm-redevelopment' },
      actionContext: {
        fencePolicy: {
          segmentBounds: { total: { min: 4, max: 4 } },
          costPolicy: { fence: { wood: 0 } },
        },
      },
    } as unknown as ActionExecutionContext
    const edges = ['H-2-4', 'H-3-4', 'V-2-4', 'V-2-5']
    expect(fenceAction.resolveChoice!(context, 'confirm', { edges }).type).toBe('ok')
    expect(player.fenceSegments).toHaveLength(4)
    expect(player.resources.wood).toBe(0)
  })
})
