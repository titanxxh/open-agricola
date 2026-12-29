import { describe, expect, it } from 'vitest'
import type { DraftGameEvent, EventSink } from '../../../contract/events'
import { asActionSpace, makeEventTestState } from '../../../engine/__tests__/event-test-helpers'
import { storeOnCardAction } from '../internal/store-on-card'

const setup = (params: Record<string, unknown>) => {
  const state = makeEventTestState()
  const player = state.players[0]!
  Object.assign(player.resources, { food: 1, reed: 2, sheep: 1 })
  const events: DraftGameEvent[] = []
  const eventSink: EventSink = {
    emit: event => { events.push(event) },
    emitMany: batch => { events.push(...batch) },
  }
  const context = { state, player, params, sourceCard: 'Test_Storage', space: asActionSpace(storeOnCardAction), actionHooks: undefined, eventSink }
  return { context, player, events }
}

describe('store-on-card', () => {
  it('stores goods from the general supply without taking anything from the player', () => {
    const { context, player, events } = setup({ food: 2 })
    expect(storeOnCardAction.execute(context).type).toBe('ok')
    expect(player.cardStates.Test_Storage?.counters).toEqual({ food: 2 })
    expect(player.resources.food).toBe(1)
    expect(events).toEqual([])
  })

  it('moves the full deposit from personal supply in one event', () => {
    const { context, player, events } = setup({ fromPlayerSupply: true, food: 1, reed: 2 })
    expect(storeOnCardAction.canBeExecutedByPlayer(context.state, player, context)).toBe(true)
    expect(storeOnCardAction.previewEffect?.(context)).toEqual({
      kind: 'resourceMovement', resources: { food: 1, reed: 2 },
      from: { kind: 'player' }, to: { kind: 'card', cardId: context.sourceCard },
    })
    expect(storeOnCardAction.execute(context).type).toBe('ok')
    expect(player.resources).toMatchObject({ food: 0, reed: 0 })
    expect(player.cardStates.Test_Storage?.counters).toEqual({ food: 1, reed: 2 })
    expect(events).toEqual([{
      type: 'resource.moved', resources: { food: 1, reed: 2 }, reason: 'cardEffect', sourceCardId: context.sourceCard,
      from: { kind: 'player', playerId: player.id },
      to: { kind: 'card', playerId: player.id, cardId: context.sourceCard },
    }])
  })

  it.each([{ reed: 3 }, { reed: -1 }, { reed: 0.5 }, { sheep: 1 }, { begging: 1 }, { unknown: 1 }])('rejects a deposit with %o before moving any goods', goods => {
    const { context, player, events } = setup({ fromPlayerSupply: true, food: 1, ...goods })
    expect(storeOnCardAction.canBeExecutedByPlayer(context.state, player, context)).toBe(false)
    expect(storeOnCardAction.execute(context).type).toBe('fail')
    expect(player.resources).toMatchObject({ food: 1, reed: 2, sheep: 1 })
    expect(player.cardStates.Test_Storage).toBeUndefined()
    expect(events).toEqual([])
  })

  it('requires a destination card for a deposit from personal supply', () => {
    const { context, player, events } = setup({ fromPlayerSupply: true, food: 1 })
    const missingCard = { ...context, sourceCard: undefined }
    expect(storeOnCardAction.canBeExecutedByPlayer(context.state, player, missingCard)).toBe(false)
    expect(storeOnCardAction.execute(missingCard).type).toBe('fail')
    expect(player.resources.food).toBe(1)
    expect(events).toEqual([])
  })
})
