import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { bonusScore, playOccupation } from './_helpers/card-play-lifecycle'
import { ok } from './_helpers/single-card-session'

const id = 'G028_Dictionary'

it.each([6, 7, 8])('uses occupied lessons and scores with %i occupations', count => {
  const session = mixedSession(7, (s, p, q) => {
    p.minorPlayed = [id]
    p.occupationPlayed = ['F114_GardeningEnthusiast', 'A098_StableArchitect', 'G106_BalanceFarmer', 'F085_CountryDoctor',
      'F141_FamilyCounselor', 'H166_Farmer', 'F166_CattleDealer'].slice(0, count - 1)
    p.occupationHand = ['A116_WoodCutter']
    for (const key of ['lessons', 'forest']) s.actionSpaces.find(a => a.id === key)!.takenBy.push({ playerId: q.id, workerId: key })
  })
  expect(session.takeAction(0, 'forest').ok).toBe(false)
  const r = ok(playOccupation(session, 'A116_WoodCutter'))
  expect(r.state.players[0]!.occupationPlayed).toHaveLength(count)
  expect(bonusScore(r, id)).toBe(Number(count >= 7))
})
