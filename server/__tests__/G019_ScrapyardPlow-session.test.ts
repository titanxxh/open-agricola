import { expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import { mixedSession } from './_helpers/classic-mixed-session'
import { choose } from './_helpers/card-play-lifecycle'
import { ok, offers } from './_helpers/single-card-session'
import { resolveNonSkipChoice, resolveSkipChoice } from './_helpers/trigger-select'

const id = 'G019_ScrapyardPlow'
const minors = ['B068_Beanfield', 'A003_PaperKnife']
const occupation = 'A119_FirewoodCollector'
const start = (minorHand = minors, played: string[] = []) => {
  const session = mixedSession(5, (_, player) => {
    player.minorPlayed = [id, ...played]
    player.minorHand = [...minors]
    player.occupationHand = [occupation]
  })
  session.state.players[0]!.minorHand = [...minorHand]
  return session
}
const plow = (session: GameSession, col: number) => ok(session.commitSelectionChoice(0, { tile: { row: 0, col } }))
const kind = (response: SessionResponse) => response.interaction.stateId === 'wait' && response.interaction.request.kind

it('removes 1 minor improvement from hand to plow 1 additional field', () => {
  const session = start()
  const offer = ok(session.takeAction(0, 'farmland'))
  const cards = ok(resolveNonSkipChoice(session, offer))
  expect(offers(cards).map(({ value }) => value)).toEqual(minors.map(card => `min:${card}`))
  expect(session.resolveChoice(0, `occ:${occupation}`).ok).toBe(false)
  choose(session, session.getState(), `min:${minors[0]}`)
  plow(session, 1)
  const player = plow(session, 2).state.players[0]!
  expect(player.fields).toHaveLength(2)
  expect(player.minorHand).toEqual([minors[1]])
  expect(player.occupationHand).toEqual([occupation])
})

it('may be declined', () => {
  const session = start()
  ok(resolveSkipChoice(session, ok(session.takeAction(0, 'farmland'))))
  const player = plow(session, 1).state.players[0]!
  expect(player.fields).toHaveLength(1)
  expect(player.minorHand).toEqual(minors)
})

it.each([
  ['without a minor improvement in hand', [], []],
  ['while Lantern House keeps the hand', minors, ['C035_LanternHouse']],
])('offers nothing %s', (_, hand, played) => {
  expect(kind(ok(start(hand, played).takeAction(0, 'farmland')))).toBe('farm-select')
})

it('offers nothing on another action space', () => {
  const response = ok(start().takeAction(0, 'day-laborer'))
  expect(kind(response)).toBe('confirm-next-player')
})
