import { expect } from 'vitest'
import type { GameSession } from '../../game/authoritative-session'
import { countCanalsLeftInSupply, getCanalEdgesInReach } from '../../../shared/domain/canals'
import { farmer } from './irrigation-card-session'
import { ownMill } from './irrigation-fixtures'
import { ok, waiting } from './single-card-session'

export const prepareCanalInterruption = (session: GameSession) => {
  farmer(session).minorPlayed.push('F079_ParkCemetery', 'W108_BeatenPath')
  ownMill(session.state, 0, 'Drainage', 'irrigation', { goods: { canal: 1 } })
  session.loadState(session.state)
}

export const usePenultimateCanal = (session: GameSession) => {
  expect(countCanalsLeftInSupply(session.state)).toBe(2)
  ok(session.takeAnytimeAction(0, 'F079_ParkCemetery-plow'))
  const build = ok(session.commitSelectionChoice(0, { tile: { row: 0, col: 3 } }))
  expect(waiting(build).request).toMatchObject({ farm: { farmType: 'canal' } })
  const edges = getCanalEdgesInReach(farmer(session), 1).slice(0, 1)
  const refreshed = ok(session.commitSelectionChoice(0, { edges }))
  expect(countCanalsLeftInSupply(session.state)).toBe(1)
  return refreshed
}
