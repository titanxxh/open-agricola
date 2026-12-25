import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { playOccupation, bonusScore } from './_helpers/card-play-lifecycle'
import { autoAdvanceRoundEnd } from './_helpers/round-end'
import { markAllWorkersUsed } from '../../shared/domain/player'

const id = 'G130_PokerPlayer'

it.each([true, false])('first occupation %s', first => {
  const session = mixedSession(5, (_, p) => {
    p.occupationHand = [id]
    if (!first) p.occupationPlayed = ['a']
  }, 3)
  expect(!!playOccupation(session, id).state.players[0]!.cardStates[id]?.flagged).toBe(first)
})

it.each([[8, 7, 9], [10, 7, 6], [12, 7, 5], [14, 7, 3], [8, 6, 0], [7, 7, 0], [10, 8, 6]])(
  'round %i ends with %i occupations for %i points', (round, count, points) => {
    const session = mixedSession(round, (s, p) => {
      p.occupationPlayed = [id, ...Array.from({ length: 6 }, (_, i) => 'test' + i)]
      if (count === 6) p.occupationPlayed.pop()
      if (count === 8) p.occupationPlayed.push('extra')
      p.cardStates[id] = { flagged: true }
      for (const actor of s.players) markAllWorkersUsed(s, actor)
    }, 3)
    expect(bonusScore(autoAdvanceRoundEnd(session), id)).toBe(points)
  },
)
