import { describe, expect, it, beforeEach } from 'vitest'
import { createInitialPlayerStats } from '../../session/stats'
import { A123_FrameBuilder } from '../../cards/A/A123_FrameBuilder'
import { PaymentSolver } from '../../actions/payment'
import { computePaymentOptionsForTest } from '../../actions/payment/__tests__/test-helpers'
import type {
  BonusModifier,
  ComplexCost,
  PlayerState,
  Resource,
  TradeModifier,
} from '../../contract/types'

const CARD_ID = 'A123_FrameBuilder'

const createMockPlayer = (
  resources: Partial<Resource>,
  houseType: PlayerState['houseType'] = 'clay',
): PlayerState => ({
  id: 'p1',
  name: 'Player 1',
  color: 'red',
  resources: {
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
    ...resources,
  },
  workers: [],
  rooms: 2,
  houseType,
  fields: [],
  roomTiles: [],
  stableTiles: [],
  improvements: [],
  minorHand: [],
  minorPlayed: [],
  occupationHand: [],
  occupationPlayed: [CARD_ID],
  extraOccupationsFromCards: [],
  playedCards: [],
  houseAnimals: {},
  stableAnimals: {},
  pastures: [],
  fenceSegments: [],
  majorEffects: { wellRounds: 0 },
  startPlayer: false,
  activeModifiers: [
    ...(A123_FrameBuilder.impl.modifiers ?? []),
  ],
  cardStates: {},
  stats: createInitialPlayerStats({ isFirstPlayer: false }),
})

beforeEach(() => {
  PaymentSolver.clearCache()
})

describe('A123_FrameBuilder', () => {
  it('card is registered and modifiers reflect construct-trade + renovation-bonus shape', () => {
    expect(A123_FrameBuilder).toBeDefined()
    expect(A123_FrameBuilder.impl.modifiers).toBeDefined()
    const modifiers = A123_FrameBuilder.impl.modifiers ?? []
    expect(modifiers.length).toBe(3)

    const construct = modifiers.filter((m) =>
      (m as TradeModifier | BonusModifier).appliesTo.includes('construct'),
    )
    expect(construct).toHaveLength(2)
    construct.forEach((m) => {
      expect(m.type).toBe('trade')
      const tm = m as TradeModifier
      expect(tm.scope).toBe('unit')
      expect(tm.from).toEqual({ wood: 1 })
    })
    const claySwap = construct.find((m) => (m as TradeModifier).to.clay === 2)
    const stoneSwap = construct.find((m) => (m as TradeModifier).to.stone === 2)
    expect((claySwap as TradeModifier).conditions).toEqual({ roomMaterialClay: 1 })
    expect((stoneSwap as TradeModifier).conditions).toEqual({ roomMaterialStone: 1 })

    const renovation = modifiers.filter((m) =>
      (m as TradeModifier | BonusModifier).appliesTo.includes('renovation'),
    )
    expect(renovation).toHaveLength(1)
    expect(renovation[0]!.type).toBe('bonus')
    const bm = renovation[0]! as BonusModifier
    expect(bm.optional).toBe(true)
    expect(bm.choices).toBeDefined()
    expect(bm.choices!.length).toBe(2)
  })

  it('construct clay house: scope:unit budget bounds k∈{0..nb}', () => {
    const player = createMockPlayer({ wood: 2, clay: 6, reed: 4 }, 'clay')
    const cost: ComplexCost = { unitFee: { clay: 5, reed: 2 }, nb: 2 }
    const solutions = computePaymentOptionsForTest(player, cost, 'construct')
    expect(solutions.length).toBeGreaterThan(0)
    const swapCounts = new Set(
      solutions.map((s) =>
        s.tradesUsed.reduce((acc, t) => acc + t.times, 0),
      ),
    )
    expect(swapCounts.has(2)).toBe(true)
    solutions.forEach((s) => {
      const total = s.tradesUsed.reduce((acc, t) => acc + t.times, 0)
      expect(total).toBeLessThanOrEqual(2)
    })
  })

  it('construct stone house: only stone-swap trade applies (clay-swap filtered by condition)', () => {
    const player = createMockPlayer({ wood: 1, stone: 3, reed: 2 }, 'stone')
    const cost: ComplexCost = { unitFee: { stone: 5, reed: 2 }, nb: 1 }
    const solutions = computePaymentOptionsForTest(player, cost, 'construct')
    expect(solutions.length).toBeGreaterThan(0)
    const swapped = solutions.some(
      (s) => (s.resourcesPaid.stone ?? 0) === 3 && (s.resourcesPaid.wood ?? 0) === 1,
    )
    expect(swapped).toBe(true)
    solutions.forEach((s) => {
      expect(s.resourcesPaid.clay ?? 0).toBe(0)
    })
  })

  it('construct wood house: A123 trade modifiers filtered out entirely', () => {
    const player = createMockPlayer({ wood: 5, reed: 2 }, 'wood')
    const cost: ComplexCost = { unitFee: { wood: 5, reed: 2 }, nb: 1 }
    const solutions = computePaymentOptionsForTest(player, cost, 'construct')
    expect(solutions.length).toBeGreaterThan(0)
    solutions.forEach((s) => {
      const used = s.tradesUsed.reduce((acc, t) => acc + t.times, 0)
      expect(used).toBe(0)
    })
  })

  it('renovation cost offers stone-save as a valid solution (BonusModifier path)', () => {
    const player = createMockPlayer({ wood: 1, stone: 2, reed: 2 }, 'stone')
    const cost: ComplexCost = { fee: { stone: 2, reed: 2 } }
    const solutions = computePaymentOptionsForTest(player, cost, 'renovation')
    expect(solutions.length).toBeGreaterThan(0)
    const swapped = solutions.some(
      (s) => (s.resourcesPaid.stone ?? 0) === 0 && (s.resourcesPaid.wood ?? 0) === 1,
    )
    expect(swapped).toBe(true)
  })
})
