import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { autoAdvanceRoundEnd } from './_helpers/round-end'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { resolveNonSkipChoice } from './_helpers/trigger-select'
import { bonusScore, playOccupation } from './_helpers/card-play-lifecycle'
import { goodsOf } from './_helpers/single-card-session'

const id = 'H147_BullKeeper'

it.each([0, 1])('buy with %i food', food => {
  const session = mixedSession(5, (_, p) => { p.occupationHand = [id]; p.resources.food = food })
  let r = playOccupation(session, id)
  if (food) r = resolveNonSkipChoice(session, r)
  expect(goodsOf(r)).toMatchObject({ cattle: food, food: 0 })
})

it.each([0, 1, 2])('exchange before scoring with %i cattle', cattle => {
  const session = mixedSession(14, (s, p) => {
    p.occupationPlayed = [id]
    p.resources.cattle = cattle
    if (cattle) p.cardStates[id] = { extraData: { animalCounts: { cattle: 1 } } }
    if (cattle === 2) {
      p.houseAnimals = { '2-0': 'cattle' }
      p.cardStates.fixture = { extraData: { passFieldAndBreedRound: 14 } }
    }
    for (const q of s.players) markAllWorkersUsed(s, q)
  })
  const r = autoAdvanceRoundEnd(session, { onChoice: () => resolveNonSkipChoice(session, session.getState()) })
  expect(r.state.gameOver).toBe(true)
  expect(goodsOf(r).cattle).toBe(Number(cattle === 2))
  expect(bonusScore(r, id)).toBe(Number(cattle > 0))
  expect(r.scores[0]!.categories.find(c => c.key === 'cattles')?.total).toBe(cattle === 2 ? 1 : -1)
})
