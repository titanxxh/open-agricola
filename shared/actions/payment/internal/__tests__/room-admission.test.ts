import { describe, expect, it } from 'vitest'
import { installOfficialCardRegistry } from '../../../../cards/__tests__/card-environment'
import type { ActionContext, ComplexCost } from '../../../../contract/types'
import { createInitialState } from '../../../../session/state-bootstrap'
import { canAffordMultipleRooms, constructAction } from '../../../effects/construct'
import { clearPaymentCache } from '../cache'
import { canPayCost, computeAllBuyableCombinations } from '../enumerate'
import { affordableRoomPayments, canAffordRooms, type ConstructPaymentInput } from '../room-payment'

installOfficialCardRegistry()

describe('room admission and complete quotes', () => {
  it('checks the entire requested minimum at a fixed price and honors both room caps', () => {
    const state = createInitialState(2238, { playerCount: 2 })
    const player = state.players[0]!
    const ctx = (actionContext?: ActionContext) => ({ state, player, actionContext, actionHooks: undefined })
    Object.assign(player.resources, { wood: 5, reed: 2 })
    const ordinary = ctx()
    expect(constructAction.costPreview!.canExecute!(ordinary)).toBe(true)
    expect(canAffordMultipleRooms(ordinary, 13)).toBe(false)
    expect(canAffordMultipleRooms(ctx({ exactCost: { wood: 2, reed: 1 } }), 2)).toBe(true)
    expect(canAffordMultipleRooms(ctx({ exactCost: { max: 1 } }), 2)).toBe(false)
    expect(canAffordMultipleRooms(ctx({ exactCost: {}, maxRooms: 1 }), 2)).toBe(false)
    expect(canAffordMultipleRooms(ctx({ exactCost: {}, allowedRoomTypes: ['stone'] }), 2)).toBe(false)
    expect(canAffordMultipleRooms(ctx({ exactCost: {} }), 1)).toBe(false)
    expect(canAffordMultipleRooms(ctx({ costOverride: { wood: -3, reed: -1 } }), 2)).toBe(true)
  })

  it('finds three affordable rooms after skipping an affordable single and an unaffordable pair', () => {
    const state = createInitialState(2238, { playerCount: 2 })
    const player = state.players[0]!
    Object.assign(player.resources, { wood: 5, reed: 6 })
    player.activeModifiers = [{
      type: 'bonus', cardId: 'quantity-discount', appliesTo: ['construct'],
      conditions: { minNumRooms: 3 }, discount: { wood: 10 }, optional: false,
    }]
    const context = { state, player, actionHooks: undefined }
    expect(canAffordMultipleRooms(context, 2)).toBe(false)
    expect(canAffordMultipleRooms(context, 3)).toBe(true)
  })

  it('keeps every payment after repeated admission and a full quote in either order', () => {
    const state = createInitialState(2238, { playerCount: 2 })
    const player = state.players[0]!
    Object.assign(player.resources, { wood: 10, reed: 4, clay: 2 })
    const input: ConstructPaymentInput = { state, payer: player, farmOwner: player, adjustments: { trades: [
      { scope: 'unit', from: { clay: 1 }, to: { wood: 2 } },
    ] } }
    clearPaymentCache()
    expect(canAffordRooms(input, 2, 1)).toBe(true)
    expect(canAffordRooms(input, 2, 2)).toBe(true)
    expect(canAffordRooms(input, 2, 2)).toBe(true)
    const quotes = Array.from(affordableRoomPayments(input, 2))
    expect(quotes.map(q => q.solutions.length)).toEqual([2, 3])
    expect(canAffordRooms(input, 2, 2)).toBe(true)
    clearPaymentCache()
    expect(Array.from(affordableRoomPayments(input, 2))).toEqual(quotes)
  })

  it('does not stop at a provider whose live stock cannot fund the room', () => {
    const state = createInitialState(2238, { playerCount: 2 })
    const player = state.players[0]!
    Object.assign(player.resources, { wood: 4, reed: 2 })
    const forest = state.actionSpaces.find(space => space.id === 'forest')!
    const input: ConstructPaymentInput = { state, payer: player, farmOwner: player, adjustments: { paymentResourceProviders: [{
      key: 'Test:wood', sourceCard: 'Test', available: 1,
      covers: [{ resource: 'wood', costAmount: 1, paymentAmount: 1 }],
      consume: { type: 'actionSpace', spaceId: 'forest', resource: 'wood' },
    }] } }
    for (const stock of [0, 1, 0]) {
      forest.resources.wood = stock
      expect(canAffordRooms(input, 1, 1)).toBe(stock > 0)
    }
  })

  it('reuses the room totals for each base fee when quoting a choice of fees', () => {
    const player = createInitialState(2238, { playerCount: 2 }).players[0]!
    Object.assign(player.resources, { wood: 6, reed: 4, stone: 1 })
    const cost: ComplexCost = {
      fees: [{ clay: 1 }, { stone: 1 }], unitFee: { wood: 5, reed: 2 }, nb: 2,
      trades: [{ scope: 'unit', from: {}, to: { wood: 2 } }],
    }
    expect(canPayCost(player, cost, 'construct')).toBe(true)
    expect(computeAllBuyableCombinations(player, cost, undefined, 'construct'))
      .toMatchObject([{ feeIndex: 1, resourcesPaid: { stone: 1, wood: 6, reed: 4 } }])
  })

  it('checks net payments, minimums and budgets before accepting a payment', () => {
    const player = createInitialState(2238, { playerCount: 2 }).players[0]!
    Object.assign(player.resources, { wood: 1, clay: 5 })
    const cost: ComplexCost = {
      unitFee: { clay: 5 }, nb: 1,
      trades: [{ scope: 'unit', from: { wood: 1 }, to: { clay: 2 } }],
      paymentBudget: { clay: 3 }, minimumResourcesPaid: { wood: 1 },
    }
    expect(canPayCost(player, cost, 'construct')).toBe(true)
    expect(canPayCost(player, { ...cost, minimumResourcesPaid: { wood: 2 } }, 'construct')).toBe(false)
    expect(canPayCost(player, { ...cost, paymentBudget: { clay: 2 } }, 'construct')).toBe(false)
    player.resources.clay = 0
    expect(canPayCost(player, {
      unitFee: { clay: 5 }, nb: 1, trades: [{ scope: 'action', from: { wood: 1 }, to: { clay: 10 }, max: 1 }],
    }, 'construct')).toBe(false)
  })
})
