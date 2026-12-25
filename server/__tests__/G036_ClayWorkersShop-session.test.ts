import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { autoAdvanceRoundEnd } from './_helpers/round-end'
import { bonusScore } from './_helpers/card-play-lifecycle'
import { goodsOf } from './_helpers/single-card-session'

const id = 'G036_ClayWorkersShop'

it.each([[4, 0, 0], [1, 3, 0], [2, 2, 1], [4, 3, 1], [4, 4, 2], [5, 5, 3]])(
  'wood %i and clay %i score %i', (wood, clay, score) => {
    const session = mixedSession(10, (_, p) => {
      p.minorPlayed = [id]
      Object.assign(p.resources, { wood, clay })
    })
    expect(bonusScore(session.takeAction(0, 'day-laborer'), id)).toBe(score)
  },
)

it.each([true, false])('exchange one of each at most once at harvest %s', take => {
  const session = mixedSession(7, (s, p) => {
    p.minorPlayed = [id]
    Object.assign(p.resources, { wood: 2, clay: 2 })
    for (const actor of s.players) markAllWorkersUsed(s, actor)
  })
  const r = autoAdvanceRoundEnd(session, { onChoice: i => {
    if (i.request.kind !== 'choice') return
    const choice = i.request.options?.find(o => (o.value !== '__skip__') === take)
    if (choice) return session.resolveChoice(i.playerIndex, choice.value)
  } })
  expect(goodsOf(r)).toMatchObject({ wood: 2 - Number(take), clay: 2 - Number(take), food: take ? 10 : 6 })
})
