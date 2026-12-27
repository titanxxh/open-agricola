import { afterEach, expect, it } from 'vitest'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { setActiveWorkerCount } from '../../shared/domain/player'
import { reserveSupplyWorker } from '../../shared/domain/supply-workers'
import type { GameSession } from '../game/authoritative-session'
import { mixedSession } from './_helpers/classic-mixed-session'
import { resolveNonSkipChoice, resolveSkipChoice } from './_helpers/trigger-select'
import { anytime, bonusPointsOn, cardSession, disposeCardSessions, endRound, goodsOf, ok } from './_helpers/single-card-session'
import { option, turn, type Answer } from './_helpers/whole-round'

const id = 'F029_Birthstone'
const PARENTS = 'A092_AdoptiveParents'
const LADY = 'F127_LadyInWaiting'
const BLOOMER = 'F150_LateBloomer'
afterEach(disposeCardSessions)

const skip: Answer = ({ playerIndex }, session) => session.resolveChoice(playerIndex, '__skip__')
const accept: Answer = ({ playerIndex, request }, session) =>
  session.resolveChoice(playerIndex, request.options!.find(entry => entry.value !== '__skip__')!.value)
const roundTwelve = (stone: number, configure: (player: PlayerState, state: GameState) => void): GameSession => {
  const session = cardSession({ round: 11, reveal: ['wish-children', 'urgent-wish-children'] }, (player, state) => {
    for (const seat of state.players) seat.resources.food = 20
    setActiveWorkerCount(player, 3)
    player.rooms = 5
    player.roomTiles.push({ row: 0, col: 0 }, { row: 0, col: 1 }, { row: 1, col: 1 })
    player.resources.stone = stone
    player.minorHand = [id]
    configure(player, state)
  })
  endRound(session, (interaction, current) => accept(interaction, current))
  expect(session.state).toMatchObject({ round: 12, currentPlayerIndex: 0 })
  return session
}
const play = (session: GameSession, points: number) =>
  turn(session, 0, 'meeting-place', option('actions.improvement.name'), ...Array.from({ length: points }, () => accept))

it.each([0, 1, 2, 3])('pays for one grown-up and one newborn of this round, not for older family, with %i stone', stone => {
  const session = roundTwelve(stone, player => { player.occupationPlayed = [PARENTS] })
  turn(session, 0, 'wish-children', skip)
  turn(session, 1, 'day-laborer')
  anytime(session, 'A92-adoptive-parents-anytime-grow')
  turn(session, 0, 'urgent-wish-children')
  turn(session, 1, 'fishing')
  expect(session.state.players[0]!.workers.map(worker => worker.isNewborn)).toEqual([false, false, false, false, true])
  const points = Math.min(2, stone)
  const response = play(session, points)
  expect(goodsOf(response).stone).toBe(stone - points)
  expect(bonusPointsOn(response, id)).toBe(points)
})

it.each([
  { joins: true, points: 1 },
  { joins: false, points: 0 },
])('pays $points for an adult who joined at the start of the round: $joins', ({ joins, points }) => {
  const session = roundTwelve(2, player => {
    if (!joins) return
    player.occupationPlayed = [LADY]
    reserveSupplyWorker(player, LADY)
  })
  expect(session.state.players[0]!.workers.filter(worker => worker.isActive)).toHaveLength(joins ? 4 : 3)
  const response = play(session, points)
  expect(goodsOf(response).stone).toBe(2 - points)
  expect(bonusPointsOn(response, id)).toBe(points)
})

it('pays for a newborn already there when the card is drawn', () => {
  const session = roundTwelve(2, player => { player.minorHand = ['__test_placeholder__'] })
  turn(session, 0, 'wish-children')
  turn(session, 1, 'day-laborer')
  session.state.players[0]!.minorHand = [id]
  session.loadState(session.state)
  expect(bonusPointsOn(play(session, 1), id)).toBe(1)
})

it.each([
  { drawn: 'before', points: 1 },
  { drawn: 'after', points: 0 },
])('pays $points for a grown-up newborn when the card is drawn $drawn the birth', ({ drawn, points }) => {
  const session = roundTwelve(2, player => {
    player.occupationPlayed = [PARENTS]
    player.minorHand = ['__test_placeholder__']
  })
  const draw = () => {
    session.state.players[0]!.minorHand = [id]
    session.loadState(session.state)
  }
  if (drawn === 'before') draw()
  turn(session, 0, 'wish-children', ...(drawn === 'before' ? [skip] : []))
  if (drawn === 'after') draw()
  turn(session, 1, 'day-laborer')
  anytime(session, 'A92-adoptive-parents-anytime-grow')
  const response = play(session, points)
  expect(response.state.players[0]!.workers.some(worker => worker.isNewborn)).toBe(false)
  expect(bonusPointsOn(response, id)).toBe(points)
})

it('pays for an adult gained at any time after the card was drawn', () => {
  const session = mixedSession(8, (state, player) => {
    state.players.forEach((seat, index) => setActiveWorkerCount(seat, index ? 3 : 2))
    player.occupationPlayed = [BLOOMER]
    player.minorHand = [id]
    player.resources.stone = 2
    player.rooms = 3
    player.roomTiles.push({ row: 0, col: 0 })
  })
  ok(session.takeAnytimeAction(0, BLOOMER))
  expect(session.state.players[0]!.workers.filter(worker => worker.isActive).map(worker => worker.isNewborn)).toEqual([false, false, false])
  expect(bonusPointsOn(play(session, 1), id)).toBe(1)
})

it.each([true, false])('pay after growth %s', take => {
  const session = mixedSession(14, (_, p) => {
    p.minorPlayed = [id]
    p.resources.stone = 1
  })
  const r = ok((take ? resolveNonSkipChoice : resolveSkipChoice)(session, session.takeAction(0, 'urgent-wish-children')))
  expect(goodsOf(r).stone).toBe(Number(!take))
  expect(bonusPointsOn(r, id)).toBe(Number(take))
})
