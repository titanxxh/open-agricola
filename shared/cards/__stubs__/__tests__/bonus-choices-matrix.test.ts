import { installOfficialCardRegistry } from '../../__tests__/card-environment'

installOfficialCardRegistry()

import { describe, expect, it, beforeEach, afterEach } from 'vitest'
import { getRegisteredCardListeners, type CardListenerRegistration } from '../../card-listeners'
import {
  STUB_BONUS_CHOICES_CARD,
  stubBonusChoicesListener,
} from '../Stub_BonusChoices'
import {
  stubBonusChoiceModifier,
} from '../Stub_BonusChoiceModifier'
import { PaymentSolver } from '../../../actions/payment'
import {
  computePaymentOptionsForTest,
  resolveCardCostForTest,
} from '../../../actions/payment/__tests__/test-helpers'
import type { GameState, PlayerState, ComplexCost } from '../../../contract/types'
import { CardRegistry } from '../../registry'
import { setActiveCardRegistry, requireActiveCardRegistry } from '../../active-registry'

let snapshot: CardListenerRegistration[] = []
const snapshotListeners = () => {
  snapshot = getRegisteredCardListeners()
}
const restoreListeners = () => {
  const fresh = new CardRegistry()
  setActiveCardRegistry(fresh)
  snapshot.forEach((l) => fresh.registerListener(l))
}

const createPlayer = (): PlayerState =>
  ({
    id: 'p1',
    name: 'P1',
    color: 'red',
    resources: {
      wood: 5, clay: 5, reed: 5, stone: 5, food: 5,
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
    occupationPlayed: [],
    houseAnimals: {},
    stableAnimals: {},
    pastures: [],
    fenceSegments: [],
    majorEffects: { wellRounds: 0 },
    startPlayer: false,
    activeModifiers: [],
    cardStates: {},
  }) as unknown as PlayerState

const createState = (player: PlayerState): GameState =>
  ({
    players: [player],
    currentPlayerIndex: 0,
  }) as unknown as GameState

describe('bonus.choices multi-path matrix', () => {
  beforeEach(() => {
    snapshotListeners()
    PaymentSolver.clearCache()
  })
  afterEach(() => {
    restoreListeners()
    PaymentSolver.clearCache()
  })

  it('Path A hook with bonus.choices expands payment combinations', () => {
    const player = createPlayer()
    player.occupationPlayed = [STUB_BONUS_CHOICES_CARD]
    const state = createState(player)
    requireActiveCardRegistry('bonus-choices-matrix').registerListener(stubBonusChoicesListener)

    const cost = resolveCardCostForTest(
      state, player, 'improvement', 'Major_TestChoices', { clay: 2, stone: 2 },
    ) as ComplexCost
    const solutions = computePaymentOptionsForTest(player, cost)
    expect(solutions.length).toBe(3)
  })

  it('Path B BonusModifier.choices expands via activeModifiers', () => {
    const player = createPlayer()
    player.activeModifiers = [stubBonusChoiceModifier]

    const cost: ComplexCost = { fee: { clay: 2, stone: 2 } }
    const solutions = computePaymentOptionsForTest(player, cost, 'construct')
    expect(solutions.length).toBe(3)
    const paidSets = solutions.map((s) => ({
      clay: s.resourcesPaid.clay ?? 0,
      stone: s.resourcesPaid.stone ?? 0,
      wood: s.resourcesPaid.wood ?? 0,
    }))
    expect(paidSets).toContainEqual({ clay: 0, stone: 2, wood: 1 })
    expect(paidSets).toContainEqual({ clay: 2, stone: 0, wood: 1 })
  })

  it('Path-B trade modifier stays inactive when resolver invoked without costType', () => {
    const player = createPlayer()
    player.occupationPlayed = [STUB_BONUS_CHOICES_CARD]
    player.activeModifiers = [{
      type: 'trade',
      cardId: 'Test_Trade',
      appliesTo: ['construct'],
      from: { food: 1 },
      to: { reed: 1 },
      max: 1,
    }]
    const state = createState(player)
    requireActiveCardRegistry('bonus-choices-matrix').registerListener(stubBonusChoicesListener)

    const cost = resolveCardCostForTest(
      state, player, 'improvement', 'Major_TestChoices', { clay: 2, stone: 2 },
    ) as ComplexCost
    expect(cost.trades).toBeUndefined()
    const solutions = computePaymentOptionsForTest(player, cost)
    expect(solutions.length).toBe(3)
    const anyUsedFoodReedTrade = solutions.some((s) =>
      s.tradesUsed?.some((t) => t.trade.from?.food !== undefined && t.trade.to?.reed !== undefined),
    )
    expect(anyUsedFoodReedTrade).toBe(false)
  })

  it('Path-B trade modifier activates when computeAllBuyableCombinations receives costType', () => {
    const player = createPlayer()
    player.activeModifiers = [{
      type: 'trade',
      cardId: 'Test_Trade',
      appliesTo: ['construct'],
      from: { food: 1 },
      to: { reed: 1 },
      max: 1,
    }]
    player.resources.reed = 0
    player.resources.food = 1
    const cost: ComplexCost = { fee: { reed: 1 } }
    const solutions = computePaymentOptionsForTest(player, cost, 'construct')
    expect(solutions.length).toBeGreaterThanOrEqual(1)
    const usedTheTrade = solutions.some((s) =>
      s.tradesUsed?.some((t) => t.trade.from?.food !== undefined && t.trade.to?.reed !== undefined),
    )
    expect(usedTheTrade).toBe(true)
  })
})
