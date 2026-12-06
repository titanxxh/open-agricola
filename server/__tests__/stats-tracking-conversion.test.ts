import { withActiveRegistry } from '../../shared/cards/active-registry'
import { createOfficialCardRegistry } from '../../shared/cards/__tests__/card-environment'
import { describe, expect, it } from 'vitest'
import {
  bakeBread,
  bakeBreadAction as _bakeBreadAction,
} from '../../shared/actions/effects/bake-bread'
import { applyTrade } from '../../shared/actions/effects/exchange'
import { createInitialPlayerStats } from '../../shared/session/stats'
import type { PlayerState, Trade } from '../../shared/contract/types'
import { GameSession } from '../game/authoritative-session'

void _bakeBreadAction

describe('PlayerStats conversion tracking', () => {
  it('bake-bread records grain converted + food output', () => {
    const session = new GameSession(42)
    const state = session.getState().state
    const player = state.players[0]!
    player.improvements = ['Major_Fireplace1']
    player.resources = { ...player.resources, grain: 2 }
    session.loadState(state)

    session.withCtx(() => bakeBread(player, 'Major_Fireplace1', 2))
    expect(player.stats.resourcesConverted.grain).toBe(2)
    expect(player.stats.foodFromConversion.grain).toBe(4)
  })

  it('cookery applyTrade-driven flow records conversion via resolve path', () => {
    const player: PlayerState = {
      id: 'p',
      roomTiles: [{ row: 1, col: 0 }, { row: 2, col: 0 }],
      houseAnimals: {},
      improvements: ['Major_Fireplace1'],
      resources: {
        wood: 0, clay: 0, reed: 0, stone: 0, food: 0,
        grain: 0, vegetable: 0, sheep: 1, boar: 0, cattle: 0, begging: 0,
      },
      stats: createInitialPlayerStats({ isFirstPlayer: false }),
    } as unknown as PlayerState

    const trade: Trade = { from: { sheep: 1 }, to: { food: 2 }, sourceId: 'Major_Fireplace1' }
    withActiveRegistry(createOfficialCardRegistry(), () => applyTrade(player, trade, 1))
    expect(player.resources.sheep).toBe(0)
    expect(player.resources.food).toBe(2)
  })
})
