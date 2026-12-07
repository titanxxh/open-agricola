import { describe, expect, it } from 'vitest'
import { createInitialState } from '../../../session/state-bootstrap'
import { ActionHookRegistry } from '../../hooks'
import { payAction } from '../pay'

describe('payAction.resolveChoice', () => {
  it.each([
    { name: 'simple', cost: { wood: 1 } },
    { name: 'complex', cost: { resources: { wood: 1 } } },
  ])('rejects a $name cost choice that is not a payment option and keeps resources', ({ cost }) => {
    const state = createInitialState(7, { playerCount: 2 })
    const player = state.players[0]!
    player.resources.wood = 3
    const result = payAction.resolveChoice!({
      actionHooks: new ActionHookRegistry(), player, state, sourceCard: undefined, eventSink: undefined,
      params: { cost, costType: 'card-effect' },
    } as never, 'stale-option')
    expect(result).toEqual({ type: 'fail', errorKey: 'log.payFail' })
    expect(player.resources.wood).toBe(3)
  })
})
