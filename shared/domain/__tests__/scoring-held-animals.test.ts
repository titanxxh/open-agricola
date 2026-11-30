import { describe, expect, it } from 'vitest'
import { GameSession } from '../../../server/game/authoritative-session'
import { getAssignedAnimalsByType } from '../animals'
import { computeScores } from '../scoring'

const NURSERY = 'CWM057_AnimalNursery'

describe('animals a card holds for scoring only', () => {
  it('join the supply and the holding card in the scoring view, without changing the state', () => {
    const session = new GameSession(5702, undefined, { playerCount: 2 })
    const { state } = session
    const player = state.players[0]!
    player.minorPlayed = [NURSERY]
    player.cardStates[NURSERY] = { extraData: { nursery: { sheep: 2, boar: 1 } } }
    player.resources.sheep = 1
    player.houseAnimals = { '2-0': 'sheep' }
    const before = JSON.stringify(state)

    const [score] = session.withCtx(() => computeScores(state))
    expect(score!.categories.filter((category) => ['sheeps', 'boars'].includes(category.key))
      .map((category) => category.quantity)).toEqual([3, 1])
    expect(JSON.stringify(state)).toBe(before)
    // Outside scoring the held animals are nobody's animals.
    expect(session.withCtx(() => getAssignedAnimalsByType(player, state))).toMatchObject({ sheep: 1, boar: 0 })
  })
})
