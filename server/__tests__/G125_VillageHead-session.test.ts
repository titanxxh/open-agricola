import { expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import { mixedSession } from './_helpers/classic-mixed-session'
import { choose, playOccupation, restoreSession } from './_helpers/card-play-lifecycle'
import { confirmTurns } from './_helpers/classic-fl'
import { goodsOf, offers, ok } from './_helpers/single-card-session'

const id = 'G125_VillageHead'
const occupations = ['A119_FirewoodCollector', 'A131_CraftTeacher']
const minor = 'B068_Beanfield'
const start = (played: string[] = []) => mixedSession(5, (_, player) => {
  player.occupationPlayed = [id]
  player.minorPlayed = played
  player.occupationHand = [...occupations]
  player.minorHand = [minor]
})
const usable = (response: SessionResponse) => response.interaction.anytimeActions.some(action => action.id === id)
const trade = (session: GameSession, card: string, good: 'wood' | 'clay' | 'reed' | 'stone') => {
  const goods = choose(session, ok(session.takeAnytimeAction(0, id)), card)
  expect(offers(goods).map(({ gained }) => gained)).toEqual([{ wood: 1 }, { clay: 1 }, { reed: 1 }, { stone: 1 }])
  return choose(session, goods, offers(goods).find(({ gained }) => gained?.[good])!.value)
}

it.each([['occ:' + occupations[0], [occupations[1]], [minor]], ['min:' + minor, occupations, []]])('trades %s for the chosen building resource', (card, left, minorsLeft) => {
  const session = start()
  const traded = trade(session, card, 'stone')
  expect(goodsOf(traded).stone).toBe(1)
  expect(traded.state.players[0]!.occupationHand).toEqual(left)
  expect(traded.state.players[0]!.minorHand).toEqual(minorsLeft)
})

it('works once per own turn, wherever in the turn it is used', () => {
  let session = start()
  expect(usable(trade(session, 'occ:' + occupations[0], 'wood'))).toBe(false)
  session = restoreSession(session)
  expect(usable(ok(session.takeAction(0, 'farmland')))).toBe(false)
  const closing = ok(session.commitSelectionChoice(0, { tile: { row: 0, col: 1 } }))
  expect(usable(closing)).toBe(false)
  expect(usable(confirmTurns(session, closing))).toBe(false)
  expect(session.takeAnytimeAction(0, id).ok).toBe(false)
  expect(usable(confirmTurns(session, ok(session.takeAction(1, 'forest'))))).toBe(true)
  session.dispose()
})

it('can be used in the turn it is played', () => {
  const session = mixedSession(5, (_, player) => {
    player.occupationHand = [id, occupations[0]!]
    player.minorHand = [minor]
  })
  expect(usable(playOccupation(session, id))).toBe(true)
  expect(goodsOf(trade(session, 'min:' + minor, 'clay')).clay).toBe(1)
})

it('offers nothing without a hand card or while Lantern House keeps the hand', () => {
  const empty = start()
  Object.assign(empty.state.players[0]!, { occupationHand: [], minorHand: [] })
  expect(usable(empty.getState())).toBe(false)
  expect(usable(start(['C035_LanternHouse']).getState())).toBe(false)
})
