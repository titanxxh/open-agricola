import { expect, it } from 'vitest'
import { playOccupation } from './_helpers/card-regression-session'
import { mixedSession } from './_helpers/classic-mixed-session'
import { endRound, occupy, offers, ok, waiting } from './_helpers/single-card-session'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { createMoorActionSpaces } from '../../shared/moor/action-spaces'
import type { GameState } from '../../shared/contract/types'

const id = 'F168_Musketeer'
const names = { 'round-5': 5, 'round-8': 8 } as const
const spaceId = (state: GameState, space: string) =>
  space in names ? state.roundActionOrder[names[space as keyof typeof names] - 1]! : space

it('marks an intersection space by space and may include unrevealed round spaces without naming them', () => {
  const session = mixedSession(3, (_, p) => { p.occupationHand = [id] }, 4)
  let r = playOccupation(session, id)
  const { roundActionOrder } = r.state
  expect(offers(r).map(offer => offer.value)).toEqual(expect.arrayContaining(['forest', '8', '13', 'copse']))
  expect(waiting(r).request.options!.find(({ value }) => value === '8')).toMatchObject({ labelKey: 'ui.roundLabel', labelParams: { round: 8 } })
  expect(waiting(r).request.options!.some(({ labelKey }) => labelKey.includes(roundActionOrder[7]!))).toBe(false)
  r = ok(session.resolveChoice(0, 'forest'))
  expect(offers(r).map(offer => offer.value).sort()).toEqual(['1', '2', '5', '8', 'clay-pit', 'farmland', 'grain-seeds'])
  expect(session.resolveChoice(0, 'fishing').ok).toBe(false)
  r = ok(session.resolveChoice(0, '8'))
  expect(r.state.players[0]!.cardStates[id]!.extraData!.spaces).toMatchObject(['forest', 5, 'clay-pit', 8].map(slot => ({ slot })))
})

it('starts over when the board of a retained game no longer joins the picked spaces', () => {
  const session = mixedSession(3, (_, p) => { p.occupationHand = [id] }, 4)
  playOccupation(session, id)
  let r = ok(session.resolveChoice(0, 'hollow-4'))
  const retained = offers(r).map(offer => offer.value)
  session.state.actionSpaces.push(...createMoorActionSpaces(4))
  r = ok(session.resolveChoice(0, retained[0]!))
  expect(offers(r).map(offer => offer.value)).toEqual(expect.arrayContaining(['forest', '8', '13']))
  expect(offers(r).map(offer => offer.value)).not.toContain('hollow-4')
  for (const slot of ['forest', '8']) r = ok(session.resolveChoice(0, slot))
  expect(r.state.players[0]!.cardStates[id]!.extraData!.spaces).toMatchObject(['forest', 5, 'clay-pit', 8].map(slot => ({ slot })))
})

const reward = (round: number, own: string[], others: string[] = [], owned = true) => {
  const session = mixedSession(round, (s, p) => {
    if (owned) p.occupationPlayed = [id]
    p.cardStates[id] = { extraData: { spaces: ['forest', 5, 'clay-pit', 8].map(slot => ({ slot })) } }
    s.actionSpaces.forEach(space => { space.takenBy = [] })
    s.players.forEach(player => markAllWorkersUsed(s, player))
    occupy(s, 0, ...own.map(space => spaceId(s, space)))
    occupy(s, 1, ...others.map(space => spaceId(s, space)))
  }, 4)
  const r = endRound(session)
  return r.state.events.flatMap(event => event.type === 'resource.moved' && event.sourceCardId === id ? [event.resources] : [])
}

it.each([
  [['forest', 'clay-pit'], { sheep: 1 }],
  [['forest', 'clay-pit', 'round-5'], { boar: 1 }],
  [['forest', 'clay-pit', 'round-5', 'round-8'], { cattle: 1 }],
])('gives an animal for %j', (own, goods) => {
  expect(reward(8, own)).toEqual([goods])
})

it('gives nothing for one own space, for spaces of others or without the card', () => {
  expect(reward(8, ['forest'], ['clay-pit', 'round-5'])).toEqual([])
  expect(reward(8, [], ['forest', 'clay-pit'])).toEqual([])
  expect(reward(8, ['forest', 'clay-pit'], [], false)).toEqual([])
})
