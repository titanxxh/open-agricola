import { installOfficialCardRegistry } from '../../../../cards/__tests__/card-environment'

installOfficialCardRegistry()

import { describe, expect, it, beforeEach, afterEach } from 'vitest'
import type { Trade } from '../../../../contract/types'
import { computeAllBuyableCombinations } from '../enumerate'
import { resolveCardCostWithModifiersDetailed } from '../preview-cost'
import { discountCardCostCandidate } from '../card-cost-candidates'
import {
  getRegisteredCardListeners,
  type CardListenerRegistration,
} from '../../../../cards/card-listeners'
import { CardRegistry } from '../../../../cards/registry'
import {
  setActiveCardRegistry,
  requireActiveCardRegistry,
} from '../../../../cards/active-registry'
import {
  createProbePlayer,
  createProbeState,
  distinctResults,
  feeResourceSet,
  runPermutations,
  solutionPaidSet,
  type ComplexCost,
} from './permutation-harness'

describe('unit-trade ordering probes (current impl applies trades in array/order sequence)', () => {
  const rowReplacement: Trade = {
    from: { wood: 1 },
    to: { clay: 3, reed: 1 },
    max: 1,
    scope: 'unit',
  }
  const reedSwap: Trade = {
    from: { wood: 1 },
    to: { reed: 2 },
    max: 1,
    scope: 'unit',
    replaceUpTo: true,
  }

  const computePaidSets = (trades: Trade[]) => {
    const player = createProbePlayer({ wood: 10, clay: 10, reed: 10, stone: 10 })
    const cost: ComplexCost = { unitFee: { clay: 5, reed: 2 }, nb: 1, trades }
    return solutionPaidSet(computeAllBuyableCombinations(player, cost))
  }

  it('payment candidate set is invariant under unit-trade permutation (D15+B145 shape)', () => {
    const runs = runPermutations([rowReplacement, reedSwap], computePaidSets)
    expect(distinctResults(runs)).toHaveLength(1)
  })

  it('every order reaches the combined row', () => {
    const combinedRow = JSON.stringify([['clay', 2], ['wood', 2]])
    expect(computePaidSets([rowReplacement, reedSwap])).toContain(combinedRow)
    expect(computePaidSets([reedSwap, rowReplacement])).toContain(combinedRow)
  })

  const claySwap: Trade = {
    from: { wood: 1 },
    to: { clay: 2 },
    max: 1,
    scope: 'unit',
  }

  it('payment candidate set is invariant under three unit-trade permutations (D15+B145+A123 shape)', () => {
    const runs = runPermutations([rowReplacement, reedSwap, claySwap], computePaidSets)
    expect(distinctResults(runs)).toHaveLength(1)
  })

  it('grouped unit trade with max 2 reaches its full usage', () => {
    const grouped: Trade = {
      from: { food: 1 },
      to: { clay: 1 },
      max: 2,
      groupId: 'probe-group',
      groupMax: 2,
      scope: 'unit',
    }
    const player = createProbePlayer({ wood: 10, clay: 10, reed: 10, stone: 10, food: 10 })
    const cost: ComplexCost = { unitFee: { clay: 3 }, nb: 1, trades: [grouped] }
    const paid = solutionPaidSet(computeAllBuyableCombinations(player, cost))
    expect(paid).toContain(JSON.stringify([['clay', 1], ['food', 2]]))
  })
})

describe('card-purchase pipeline ordering probes (current impl folds listeners by order desc, then id)', () => {
  let snapshot: CardListenerRegistration[] = []

  beforeEach(() => {
    snapshot = getRegisteredCardListeners()
  })

  afterEach(() => {
    const fresh = new CardRegistry()
    setActiveCardRegistry(fresh)
    snapshot.forEach((listener) => fresh.registerListener(listener))
  })

  type SyntheticCardCostListener = {
    cardId: string
    mandatory?: boolean
    deriveCardCostCandidate: NonNullable<
      CardListenerRegistration['deriveCardCostCandidate']
    >
  }

  const computeFeeSets = (listeners: SyntheticCardCostListener[]) => {
    const fresh = new CardRegistry()
    setActiveCardRegistry(fresh)
    snapshot.forEach((listener) => fresh.registerListener(listener))

    const player = createProbePlayer()
    player.occupationPlayed = listeners.map((listener) => listener.cardId)
    const state = createProbeState(player)
    const registry = requireActiveCardRegistry('permutation-probe')
    listeners.forEach((listener, index) => {
      registry.registerListener({
        id: `probe-listener-${String.fromCharCode(97 + index)}`,
        cardIds: [listener.cardId],
        phases: ['computeCosts'],
        actions: ['improvement'],
        handler: () => undefined,
        ...(listener.mandatory ? { cardCostCandidateMandatory: true } : {}),
        deriveCardCostCandidate: listener.deriveCardCostCandidate,
      })
    })
    const result = resolveCardCostWithModifiersDetailed(
      state, player, 'improvement', 'Major_Test', { clay: 1, stone: 2 },
    )
    const cost = result.cost
    const fees = typeof cost === 'object' && 'fees' in cost && cost.fees
      ? cost.fees
      : [cost as Record<string, number>]
    return feeResourceSet(fees)
  }

  const fixedPrice: SyntheticCardCostListener = {
    cardId: 'ProbeFixed',
    deriveCardCostCandidate: (_context, candidate) =>
      candidate.sources.includes('ProbeFixed')
        ? null
        : { resources: { clay: 1, stone: 1 }, originalFeeIndex: candidate.originalFeeIndex, sources: ['ProbeFixed'] },
  }
  const stoneDiscount: SyntheticCardCostListener = {
    cardId: 'ProbeDiscount',
    deriveCardCostCandidate: (_context, candidate) =>
      discountCardCostCandidate(candidate, 'ProbeDiscount', { stone: 1 }),
  }

  it('candidate set is invariant under listener naming permutation (fixed-price + discount shape)', () => {
    const runs = runPermutations([fixedPrice, stoneDiscount], computeFeeSets)
    expect(distinctResults(runs)).toHaveLength(1)
  })

  it('every naming order lets the discount reach the fixed row', () => {
    const discounted = JSON.stringify([['clay', 1]])
    expect(computeFeeSets([fixedPrice, stoneDiscount])).toContain(discounted)
    expect(computeFeeSets([stoneDiscount, fixedPrice])).toContain(discounted)
  })

  const deriveFromDiscounted: SyntheticCardCostListener = {
    cardId: 'ProbeDerive',
    deriveCardCostCandidate: (_context, candidate) =>
      candidate.sources.includes('ProbeDiscount')
        ? {
            ...candidate,
            resources: { ...candidate.resources, clay: (candidate.resources.clay ?? 0) + 1 },
            sources: [...candidate.sources, 'ProbeDerive'],
          }
        : null,
  }

  it('candidate set is invariant under listener naming permutation (derive-from-derived shape)', () => {
    const runs = runPermutations([stoneDiscount, deriveFromDiscounted], computeFeeSets)
    expect(distinctResults(runs)).toHaveLength(1)
  })
})

describe('real-card and bonus-stage permutation properties (#292)', () => {
  let snapshot: CardListenerRegistration[] = []

  beforeEach(() => {
    snapshot = getRegisteredCardListeners()
  })

  afterEach(() => {
    const fresh = new CardRegistry()
    setActiveCardRegistry(fresh)
    snapshot.forEach((listener) => fresh.registerListener(listener))
  })

  it('payment set is invariant under trade and capped-bonus array permutations', () => {
    const player = createProbePlayer({ wood: 10, clay: 10, reed: 10, stone: 10, food: 10 })
    const trades = [
      { from: { food: 1 }, to: { stone: 1 }, max: 1 },
      { from: { wood: 1 }, to: { clay: 2 }, max: 1 },
    ]
    const bonuses = [
      {
        optional: true,
        capDiscountAtCost: true,
        choices: [
          { discount: { stone: 1 }, capDiscountAtCost: true },
          { discount: { stone: 2 }, capDiscountAtCost: true },
        ],
        sources: ['ProbeHoarder'],
      },
      { discount: { clay: 1 }, optional: false, sources: ['ProbeDiscount'] },
    ]
    const compute = (orderedTrades: typeof trades, orderedBonuses: typeof bonuses) =>
      solutionPaidSet(computeAllBuyableCombinations(player, {
        fee: { clay: 2, stone: 2 },
        trades: orderedTrades,
        bonuses: orderedBonuses,
      }))
    const results = runPermutations(trades, (tradePerm) =>
      runPermutations(bonuses, (bonusPerm) => compute(tradePerm, bonusPerm))
        .map((run) => JSON.stringify(run.result)),
    )
    const flattened = results.flatMap((run) => run.result)
    expect(new Set(flattened).size).toBe(1)
  })
})
