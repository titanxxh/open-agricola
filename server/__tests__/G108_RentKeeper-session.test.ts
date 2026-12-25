import { afterEach, expect, it } from 'vitest'
import { revealRoundSpaces } from './_helpers/session-fixtures'
import { playOccupation } from './_helpers/card-regression-session'
import { cardSession, disposeCardSessions, ok } from './_helpers/single-card-session'

afterEach(disposeCardSessions)

it.each([true, false])('G108 opponent becomes stone %s', stone => {
  const s = cardSession({ round: 10 }, (player, state) => {
    player.occupationPlayed = ['G108_RentKeeper']
    state.currentPlayerIndex = 1
    state.players[1]!.houseType = stone ? 'clay' : 'wood'
    Object.assign(state.players[1]!.resources, { clay: 2, stone: 2, reed: 1 })
    revealRoundSpaces(state, 'house-redevelopment')
  })
  const r = ok(s.takeAction(1, 'house-redevelopment'))
  expect(r.state.players[1]!.houseType).toBe(stone ? 'stone' : 'clay')
  expect(
    r.state.futureMeeples.filter(x => x.cardId === 'G108_RentKeeper').map(x => [x.playerId, x.round, x.resources.food]),
  ).toEqual(stone ? [11, 12, 13, 14].map(n => ['p1', n, 2]) : [])
})

it.each([10, 14])('G108 on play at round %i', round => {
  const id = 'G108_RentKeeper'
  const s = cardSession({ round }, (player, state) => {
    player.occupationHand = [id]
    state.players[1]!.houseType = 'stone'
  })
  expect(ok(playOccupation(s, id)).state.futureMeeples.filter(x => x.cardId === id)).toHaveLength(14 - round)
})
