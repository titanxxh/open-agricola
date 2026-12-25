import { afterEach, expect, it } from 'vitest'
import { familySize, workersAvailable } from '../../shared/domain/player'
import { playOccupation } from './_helpers/card-regression-session'
import type { SessionResponse } from '../game/authoritative-session'
import { cardSession, disposeCardSessions, ok, endRound } from './_helpers/single-card-session'

afterEach(disposeCardSessions)

const bonus = (r: SessionResponse, id: string, seat = 0) =>
  r
    .scores![seat]!.categories.find(c => c.key === 'cardBonusVp')
    ?.entries?.find(e => e.type === 'bonus' && e.cardId === id)?.score ?? 0

it.each([12, 13])('F134 held people after round %i', round => {
  const s = cardSession({ round }, (player, state) => {
    for (const participant of state.players) participant.resources.food = 12

    player.occupationPlayed = ['F134_Convict24601']
  })
  const r = endRound(s)
  expect(r.state.round).toBe(round + 1)
  expect(r.state.players.map(familySize)).toEqual([2, 2])
  expect(r.state.players.map(p => workersAvailable(r.state, p))).toEqual([1, 2])
  expect(r.state.players.map(p => p.resources.food)).toEqual(round === 13 ? [8, 8] : [12, 12])
  ok(s.takeAction(r.state.currentPlayerIndex, 'forest'))
})

it('F134 round 14 immediate points and no loss this round', () => {
  const id = 'F134_Convict24601'
  const s = cardSession({ round: 14 }, (player, state) => {
    for (const participant of state.players) participant.resources.food = 12
    player.occupationHand = [id]
  })
  const r = ok(playOccupation(s, id))
  expect(bonus(r, id)).toBe(2)
  expect(workersAvailable(r.state, r.state.players[0]!)).toBe(1)
})
