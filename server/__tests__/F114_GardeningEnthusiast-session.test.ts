import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { autoAdvanceRoundEnd } from './_helpers/round-end'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { bonusScore, playOccupation } from './_helpers/card-play-lifecycle'
import { goodsOf } from './_helpers/single-card-session'

const id = 'F114_GardeningEnthusiast'

it('grants both crops when played', () => {
  const session = mixedSession(1, (_, p) => { p.occupationHand = [id] })
  expect(playOccupation(session, id).state.players[0]!.resources).toMatchObject({ grain: 1, vegetable: 1 })
})

it.each([[1, 0, -1], [0, 0, -2], [2, 1, 0]])('returns %i grain and %i vegetables up to one each, scores %i', (grain, vegetable, score) => {
  const session = mixedSession(14, (state, p) => {
    p.occupationPlayed = [id]
    Object.assign(p.resources, { grain, vegetable })
    for (const q of state.players) markAllWorkersUsed(state, q)
  })
  const r = autoAdvanceRoundEnd(session)
  expect(r.state.gameOver).toBe(true)
  expect(goodsOf(r)).toMatchObject({ grain: Math.max(0, grain - 1), vegetable: 0 })
  expect(bonusScore(r, id)).toBe(score)
})
