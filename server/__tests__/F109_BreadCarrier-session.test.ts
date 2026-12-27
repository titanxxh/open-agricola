import { expect, it } from 'vitest'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { mixedSession } from './_helpers/classic-mixed-session'
import { playOccupation, playImprovement } from './_helpers/card-play-lifecycle'
import { option, turn, type Answer } from './_helpers/whole-round'

const id = 'F109_BreadCarrier'
const OVEN = 'Major_ClayOven'
const KITCHEN = 'H060_BakersKitchen'
const choose = (value: string): Answer => ({ playerIndex }, session) => session.resolveChoice(playerIndex, value)
const secondPlayerStarts = (round: number, configure: (player: PlayerState, opponent: PlayerState, state: GameState) => void) =>
  mixedSession(round, (state, player, opponent) => {
    state.currentPlayerIndex = 1
    state.players.forEach((seat, index) => { seat.startPlayer = index === 1 })
    state.availableMajorImprovements = [OVEN]
    opponent.minorHand = [KITCHEN, 'B003_Moonshine']
    Object.assign(opponent.resources, { clay: 3, stone: 3 })
    configure(player, opponent, state)
  })
const buildAndReturnOven = (session: ReturnType<typeof secondPlayerStarts>) => {
  turn(session, 1, 'major-improvement', choose(OVEN))
  expect(session.state.players[1]!.improvements).toContain(OVEN)
  turn(session, 0, 'day-laborer')
  turn(session, 1, 'meeting-place', option('actions.improvement.name'), choose(KITCHEN), choose('__skip__'))
  expect(session.state.players[1]!.improvements).not.toContain(OVEN)
}

it.each([
  { round: 11, oven: true, rounds: [12, 13, 14] },
  { round: 11, oven: false, rounds: [] },
  { round: 14, oven: true, rounds: [] },
])('on play in round $round after an oven was built and returned: $oven', ({ round, oven, rounds }) => {
  const session = secondPlayerStarts(round, player => { player.occupationHand = [id] })
  if (oven) buildAndReturnOven(session)
  else session.state.currentPlayerIndex = 0
  const r = playOccupation(session, id)
  const entries = r.state.futureMeeples.filter(e => e.cardId === id)
  expect(entries.map(e => e.round)).toEqual(rounds)
  for (const entry of entries) expect(entry.resources).toEqual({ food: 1 })
})
it('counts an oven returned while another player held the card', () => {
  const session = secondPlayerStarts(10, (_player, opponent) => {
    opponent.occupationHand = [id]
  })
  buildAndReturnOven(session)
  turn(session, 0, 'forest')
  turn(session, 1, 'meeting-place', option('actions.improvement.name'), choose('pass'))
  expect(session.state.players[0]!.occupationHand).toContain(id)
  const r = playOccupation(session, id)
  expect(r.state.futureMeeples.filter(e => e.cardId === id).map(e => [e.playerId, e.round]))
    .toEqual([12, 13, 14].map(round => [r.state.players[0]!.id, round]))
})

it.each([true, false])('another player buys an oven, already used %s', used => {
  const session = mixedSession(12, (s, p, q) => {
    q.occupationPlayed = [id]
    q.cardStates[id] = { flagged: used }
    s.availableMajorImprovements = ['Major_ClayOven']
    Object.assign(p.resources, { clay: 3, stone: 1 })
  })
  const r = playImprovement(session, 'Major_ClayOven')
  const entries = r.state.futureMeeples.filter(e => e.cardId === id)
  expect(entries.map(e => e.round)).toEqual(used ? [] : [13, 14])
  expect(entries.every(e => e.playerId === r.state.players[1]!.id)).toBe(true)
  expect(r.state.players[1]!.cardStates[id]?.flagged).toBe(true)
})
