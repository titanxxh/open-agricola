import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession } from '../game/authoritative-session'
import type { PlayerState } from '../../shared/contract/types'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { createWorkSession } from './_helpers/session-fixtures'

const sessions: GameSession[] = []

const harvestWithFields = (fields: PlayerState['fields']) => {
  const session = createWorkSession({
    configure: state => {
      state.round = 4
      state.players[0]!.fields = fields
      state.players.forEach(player => markAllWorkersUsed(state, player))
    },
  })
  sessions.push(session)
  expect(session.getState().state.players[0]!.stats).toMatchObject({ harvestedGrain: 0, harvestedVegetable: 0 })
  const resp = session.performRoundEnd()
  expect(resp.ok, resp.error).toBe(true)
  expect(resp.state.roundPhase).toBe('feeding')
  expect(resp.interaction).toMatchObject({ stateId: 'wait', playerIndex: 0, request: { kind: 'feed' } })
  return resp
}

describe('PlayerStats harvest tracking', () => {
  afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

  it('grain reaped from fields adds to harvestedGrain (1 per field)', () => {
    const resp = harvestWithFields([
      { row: 0, col: 0, stacks: [{ kind: 'grain', remaining: 2 }] },
      { row: 0, col: 1, stacks: [{ kind: 'grain', remaining: 2 }] },
    ])

    const player = resp.state.players[0]!
    expect(player.stats.harvestedGrain).toBe(2)
    expect(player.stats.harvestedVegetable).toBe(0)
    expect(resp.state.players[1]!.stats.harvestedGrain).toBe(0)
  })

  it('vegetable reaped tracked separately', () => {
    const resp = harvestWithFields([
      { row: 0, col: 0, stacks: [{ kind: 'vegetable', remaining: 1 }] },
    ])

    const player = resp.state.players[0]!
    expect(player.stats.harvestedVegetable).toBe(1)
    expect(player.stats.harvestedGrain).toBe(0)
  })

  it('harvest reap summary keeps harvested crop details during field phase', () => {
    const resp = harvestWithFields([
      { row: 0, col: 0, stacks: [{ kind: 'grain', remaining: 2 }] },
      { row: 0, col: 1, stacks: [{ kind: 'vegetable', remaining: 1 }] },
    ])

    const player = resp.state.players[0]!
    const summary = resp.state.harvestReapSummary![player.id]!
    expect(summary.harvestedCrops).toEqual([
      { row: 0, col: 0, crop: 'grain', amount: 1, sources: ['base'] },
      { row: 0, col: 1, crop: 'vegetable', amount: 1, sources: ['base'] },
    ])
    expect(summary.harvestCountApplications).toEqual([
      { row: 0, col: 0, crop: 'grain', count: 1, sources: ['base'], tags: [], scope: 'top-stack' },
      { row: 0, col: 1, crop: 'vegetable', count: 1, sources: ['base'], tags: [], scope: 'top-stack' },
    ])
    expect(resp.state.harvestReapSummary![resp.state.players[1]!.id]!.harvestedCrops).toEqual([])
  })
})
