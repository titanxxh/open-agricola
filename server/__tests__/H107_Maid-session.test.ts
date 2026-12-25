import { afterEach, expect, it } from 'vitest'
import { playOccupation } from './_helpers/card-regression-session'
import { cardSession, disposeCardSessions, endRound } from './_helpers/single-card-session'

afterEach(disposeCardSessions)

it.each([true, false])('H107 free in hand %s', present => {
  const id = present ? 'H107_Maid' : 'F139_MasterCook'
  const s = cardSession({ round: 5 }, player => {
    player.occupationPlayed = ['B085_FarmHand']
    player.occupationHand = [id]
    player.resources.food = 0
  })
  const r = playOccupation(s, id)
  expect(r.state.players[0]!.occupationPlayed.includes(id)).toBe(present)
  expect(r.state.players[0]!.resources.food).toBe(0)
})

it.each(['wood', 'clay', 'stone'] as const)('H107 start of the round with a %s house', house => {
  const session = cardSession({ round: 5 }, player => {
    player.houseType = house
    player.occupationPlayed = ['H107_Maid']
  })
  expect(endRound(session).state.players[0]!.resources.food).toBe(Number(house !== 'wood'))
})
