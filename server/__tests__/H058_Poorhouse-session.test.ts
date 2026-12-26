import { expect, it } from 'vitest'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { mixedSession } from './_helpers/classic-mixed-session'
import { autoAdvanceRoundEnd } from './_helpers/round-end'

const id = 'H058_Poorhouse'
const nextRound = (food: number[], played = true, seed = 0) => {
  const session = mixedSession(5, (state, player) => {
    state.rngTick = seed
    if (played) player.minorPlayed = [id]
    state.players.forEach((actor, seat) => {
      actor.resources.food = food[seat]!
      markAllWorkersUsed(state, actor)
    })
  }, food.length)
  const { state } = autoAdvanceRoundEnd(session)
  return { gained: state.players.map((player, seat) => player.resources.food - food[seat]!), undo: session.canUndoAction?.(0) ?? false }
}

it.each([
  ['the owner before other tied players', [2, 2, 2], [1, 0, 0]],
  ['the owner alone', [0, 1, 4], [1, 0, 0]],
  ['the only other player with the least food', [5, 1, 3], [0, 1, 0]],
])('gives 1 food to %s', (_, food, gained) => {
  expect(nextRound(food).gained).toEqual(gained)
})

it('picks one of the other tied players at random and seals undo', () => {
  const seen = new Set<string>()
  for (let seed = 0; seed < 10; seed++) {
    const { gained, undo } = nextRound([5, 1, 1], true, seed)
    seen.add(gained.join())
    expect(undo).toBe(false)
  }
  expect([...seen].sort()).toEqual(['0,0,1', '0,1,0'])
})

it('gives nothing when it is not in play', () => {
  expect(nextRound([2, 2, 2], false).gained).toEqual([0, 0, 0])
})
