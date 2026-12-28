import { describe, expect, it } from 'vitest'
import { GameSession } from '../../../server/game/authoritative-session'
import { computeScores } from '../scoring'

const HEN_KEEPER = 'G153_HenKeeper'

describe('crops a card holds', () => {
  it('join the grain category without entering the supply', () => {
    const session = new GameSession(15301, undefined, { playerCount: 2 })
    const { state } = session
    const player = state.players[0]!
    player.occupationPlayed = [HEN_KEEPER]
    player.cardStates[HEN_KEEPER] = { counters: { grain: 3 } }
    player.resources.grain = 1
    player.fields = [{ row: 0, col: 1, stacks: [{ kind: 'grain', remaining: 2 }] }]
    const before = JSON.stringify(state)

    const [score] = session.withCtx(() => computeScores(state))
    expect(score!.categories.find((category) => category.key === 'grains')?.quantity).toBe(6)
    expect(JSON.stringify(state)).toBe(before)
  })
})
