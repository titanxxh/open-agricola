import { afterEach, expect, it } from 'vitest'
import { familySize, workersAvailable } from '../../shared/domain/player'
import { cardSession, disposeCardSessions, ok, endRound, playMinor } from './_helpers/single-card-session'

afterEach(disposeCardSessions)

it.each([12, 13])('G035 held people after round %i', round => {
  const s = cardSession({ round }, (_player, state) => {
    for (const participant of state.players) participant.resources.food = 12

    state.players[1]!.minorPlayed = ['G035_Honeymoon']
  })
  const r = endRound(s)
  expect(r.state.round).toBe(round + 1)
  expect(r.state.players.map(familySize)).toEqual([2, 2])
  expect(r.state.players.map(p => workersAvailable(r.state, p))).toEqual([2, round === 13 ? 0 : 2])
  expect(r.state.players.map(p => p.resources.food)).toEqual(round === 13 ? [8, 8] : [12, 12])
  ok(s.takeAction(r.state.currentPlayerIndex, 'forest'))
})

it.each([13, 14])('G035 must be played before round 14 (round %i)', round => {
  const id = 'G035_Honeymoon'
  const session = cardSession({ round }, player => {
    player.minorHand = [id]
    player.resources.food = 2
  })
  const response = playMinor(session, id)
  expect(response.state.players[0]!.minorPlayed.includes(id)).toBe(round === 13)
  expect(response.state.players[0]!.resources.food).toBe(round === 13 ? 0 : 2)
})
