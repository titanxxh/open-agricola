import { describe, expect, it } from 'vitest'
import { GameSession } from '../../../server/game/authoritative-session'
import { withActiveRegistry } from '../../cards/active-registry'
import { createOfficialCardRegistry } from '../../cards/__tests__/card-environment'
import { computeScores } from '../scoring'

const registry = createOfficialCardRegistry()
registry.loadImpl('TEST_KeepSheepNegatives', {
  effect: { id: 'TEST_KeepSheepNegatives', getRuleContributions: () => ({ negativeScoreCategories: ['empty', 'sheeps'] }) },
  reaches: [],
})
registry.loadImpl('TEST_SharedPenalty', {
  effect: { id: 'TEST_SharedPenalty', computeSharedPostScore: (_state, _owner, summaries) => summaries.map(({ playerId }) => ({ playerId, score: -2 })) },
  reaches: [],
})

const scores = (occupations: string[]) => {
  const session = new GameSession(13201, undefined, { playerCount: 2 })
  const { state } = session
  for (const player of state.players) {
    player.occupationPlayed = []
    player.minorPlayed = []
    player.improvements = []
    player.cardStates = {}
    player.pastures = []
    player.fields = []
  }
  state.players[0]!.occupationPlayed = occupations
  state.players[1]!.occupationPlayed = ['TEST_SharedPenalty']
  const [owner, other] = withActiveRegistry(registry, () => computeScores(state))
  const total = (key: string) => owner!.categories.find((category) => category.key === key)?.total
  return { owner: owner!, other: other!, total }
}

describe('negative score categories', () => {
  it('keeps negative points only in the listed categories', () => {
    const { owner, total } = scores(['TEST_KeepSheepNegatives'])
    expect([total('sheeps'), total('empty'), total('boars'), total('fields')]).toEqual([-1, -13, 0, 0])
    expect(owner.categories.find((category) => category.key === 'cardBonusVp')?.entries ?? []).toEqual([])
  })

  it('intersects the lists of several cards', () => {
    const { total } = scores(['TEST_KeepSheepNegatives', 'H132_YeomanFarmer'])
    expect([total('sheeps'), total('empty')]).toEqual([0, -13])
  })

  it('still gives shared negative points to players without a list', () => {
    const { other } = scores(['H132_YeomanFarmer'])
    expect(other.categories.find((category) => category.key === 'cardBonusVp')?.total).toBe(-2)
  })
})
