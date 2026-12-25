import { expect, it } from 'vitest'
import { bonusScore } from './_helpers/card-play-lifecycle'
import { mixedSession } from './_helpers/classic-mixed-session'
import { offers, ok, playMinor, scheduled, settle } from './_helpers/single-card-session'
import type { GameState, PlayerState } from '../../shared/contract/types'

const id = 'H036_MadonnaStatue'
const start = (majors: string[], minors: string[], configure: (state: GameState, player: PlayerState) => void = () => {}) => mixedSession(5, (s, p) => {
  p.minorHand = [id]
  p.improvements = majors
  p.minorPlayed = minors
  s.availableMajorImprovements = s.availableMajorImprovements.filter(card => !majors.includes(card))
  configure(s, p)
})

it('removes a major and a minor improvement together with the goods they still owe', () => {
  const session = start(['Major_Well', 'Major_Joinery'], ['G055_Aquavit'], (s, p) => {
    s.futureMeeples = ['Major_Well', 'G055_Aquavit', 'Major_Joinery'].map((cardId, i) => ({ id: `m${i}`, round: 7, playerId: p.id, cardId, resources: { food: 1 } }))
  })
  expect(offers(playMinor(session, id)).map(offer => offer.value)).toEqual(['Major_Well', 'Major_Joinery', 'G055_Aquavit'])
  expect(offers(ok(session.resolveChoice(0, 'Major_Well'))).map(offer => offer.value)).toEqual(['Major_Joinery', 'G055_Aquavit'])
  const r = ok(session.resolveChoice(0, 'G055_Aquavit'))
  const player = r.state.players[0]!
  expect([player.improvements, player.minorPlayed]).toEqual([['Major_Joinery'], [id]])
  expect(r.state.availableMajorImprovements).toContain('Major_Well')
  expect(player.minorHand).not.toContain('G055_Aquavit')
  expect(['Major_Well', 'G055_Aquavit', 'Major_Joinery'].map(card => scheduled(r, card).length)).toEqual([0, 0, 1])
  expect(bonusScore(r, id)).toBe(0)
})

it('asks for a new place for animals kept on a removed card', () => {
  const card = 'C011_WildlifeReserve'
  const session = start(['Major_Joinery'], [card, 'G055_Aquavit'], (_, p) => {
    p.pastures = []
    p.resources.sheep = 1
    p.cardStates[card] = { extraData: { animalCounts: { sheep: 1 } } }
    p.houseAnimals = {}
  })
  playMinor(session, id)
  ok(session.resolveChoice(0, 'Major_Joinery'))
  const r = ok(session.resolveChoice(0, card))
  expect(r.interaction).toMatchObject({ request: { kind: 'animal-reorg' } })
  expect(settle(session, r).state.players[0]!.resources.sheep).toBe(1)
})

it('takes the action space of a removed card out of play', () => {
  const card = 'A039_Chapel'
  const session = start(['Major_Joinery'], [card, 'G055_Aquavit'])
  expect(session.getState().state.actionSpaces.map(space => space.id)).toContain(card)
  playMinor(session, id)
  ok(session.resolveChoice(0, 'Major_Joinery'))
  const r = ok(session.resolveChoice(0, card))
  expect(r.state.actionSpaces.map(space => space.id)).not.toContain(card)
})

it.each([
  ['one improvement', ['Major_Joinery'], [], undefined],
  ['a pledged second improvement', ['Major_Joinery', 'Major_Well'], [], 'Major_Well'],
])('cannot be played with %s', (_, majors, minors, pledged) => {
  const session = start(majors, minors, (_s, p) => {
    if (pledged) p.cardStates[pledged] = { pledge: { sourceCardId: 'CWM039_Pawnbroker' } }
  })
  expect(playMinor(session, id).state.players[0]!.minorHand).toContain(id)
})
