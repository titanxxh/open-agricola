import { afterEach, describe, expect, it } from 'vitest'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { readRoundRecord } from '../../shared/cards/helpers/round-record'
import type { GameSession } from '../game/authoritative-session'
import { anytimeIds, disposeCardSessions, ok, type SingleCardSetup } from './_helpers/single-card-session'
import { seenBy } from './_helpers/viewer-payload'
import { commit, finishRound, option, turn, wholeRound, type Answer } from './_helpers/whole-round'

const COWBOY = 'F102_CowboyAndMother'
const PATRIOT = 'CFL056_FlemishPatriot'
const OVERSEER = 'H088_FenceOverseer'
const BASSINET = 'A025_Bassinet'
const SWAGMAN = 'A129_Swagman'
const MOONSHINE = 'B003_Moonshine'
const STABLE_CLEANER = 'C094_StableCleaner'
afterEach(disposeCardSessions)

const round = (configure: (player: PlayerState, state: GameState) => void, setup: SingleCardSetup = {}) =>
  wholeRound({ round: 5, ...setup }, (player, state) => {
    for (const seat of state.players) {
      seat.pastures = []
      seat.resources.food = 20
    }
    configure(player, state)
  })
const choose = (value: string): Answer => ({ playerIndex }, session) => session.resolveChoice(playerIndex, value)
const accept: Answer = ({ playerIndex, request }, session) =>
  session.resolveChoice(playerIndex, request.options!.find(entry => entry.value !== '__skip__')!.value)
const stable = commit({ stables: [{ row: 0, col: 2 }] })
const buildAnytimeStable = (session: GameSession, seat: number) => {
  ok(session.takeAnytimeAction(seat, 'C94-stable-cleaner-anytime'))
  ok(session.commitSelectionChoice(seat, { stables: [{ row: 0, col: 2 }] }))
}
const passOn = (session: GameSession, seat: number) =>
  turn(session, seat, 'meeting-place', option('actions.improvement.name'), choose('pass'))
const foodFrom = (session: GameSession, cardId: string, at: number) => session.state.events.flatMap(event =>
  event.type === 'resource.moved' && event.sourceCardId === cardId && event.round === at ? [event.resources.food] : [])

describe('A record of the round belongs to the card, whoever holds it', () => {
  it('keeps the uses counted by the previous holder of Cowboy and Mother', () => {
    const session = round((player, state) => {
      player.occupationPlayed = [SWAGMAN]
      player.resources.wood = 2
      Object.assign(state.players[1]!, { occupationHand: [COWBOY], minorHand: [MOONSHINE] })
    })
    const { round: at } = session.state
    turn(session, 0, 'grain-seeds', accept, stable)
    passOn(session, 1)
    expect(session.state.players[0]!.occupationHand).toContain(COWBOY)
    turn(session, 0, 'lessons')
    expect(readRoundRecord(session.state, COWBOY)).toEqual({ p1: 3, p2: 1 })
    finishRound(session)
    expect(foodFrom(session, COWBOY, at)).toEqual([])
  })

  it('gives the new holder only their own uses', () => {
    const session = round(player => {
      Object.assign(player, { occupationHand: [COWBOY], minorHand: [MOONSHINE], occupationPlayed: [SWAGMAN] })
      player.resources.wood = 2
    })
    const { round: at } = session.state
    turn(session, 0, 'grain-seeds', accept, stable)
    turn(session, 1, 'day-laborer')
    passOn(session, 0)
    turn(session, 1, 'lessons')
    finishRound(session)
    expect(session.state.players[1]!.occupationPlayed).toContain(COWBOY)
    expect(foodFrom(session, COWBOY, at)).toEqual([1])
  })

  it.each([
    { startSeat: 0, reward: [] },
    { startSeat: 1, reward: [1] },
  ])('knows whether Lessons is the first space the new holder of Flemish Patriot uses, seat $startSeat starting', ({ startSeat, reward }) => {
    const session = round((_, state) => {
      Object.assign(state.players[1]!, { occupationHand: [PATRIOT], minorHand: [MOONSHINE] })
      state.players.forEach((seat, index) => { seat.startPlayer = index === startSeat })
    })
    expect(session.state).toMatchObject({ round: 6, currentPlayerIndex: startSeat })
    if (startSeat === 0) turn(session, 0, 'day-laborer')
    passOn(session, 1)
    turn(session, 0, 'lessons')
    expect(session.state.players[0]!.occupationPlayed).toContain(PATRIOT)
    expect(foodFrom(session, PATRIOT, 6)).toEqual(reward)
  })

  it('lets the new holder of Fence Overseer fence a stable built before the pass', () => {
    const session = round((player, state) => {
      for (const seat of state.players) {
        seat.resources.wood = 1
        seat.occupationPlayed = [STABLE_CLEANER]
      }
      Object.assign(state.players[1]!, { occupationHand: [OVERSEER], minorHand: [MOONSHINE] })
    })
    buildAnytimeStable(session, 0)
    turn(session, 0, 'day-laborer')
    buildAnytimeStable(session, 1)
    passOn(session, 1)
    expect(anytimeIds(ok(session.takeAction(0, 'lessons')))).toContain(OVERSEER + '-fence')
  })
})

describe('A record kept in hand', () => {
  it('is taken back when the counted action is undone', () => {
    const session = round((_, state) => { state.players[1]!.occupationHand = [COWBOY] })
    ok(session.takeAction(0, 'day-laborer'))
    expect(readRoundRecord(session.state, COWBOY)).toEqual({ p1: 1 })
    ok(session.undoAction())
    expect(readRoundRecord(session.state, COWBOY)).toBeUndefined()
  })

  it('ends with its round', () => {
    const session = round(player => { player.minorHand = [BASSINET] })
    turn(session, 0, 'day-laborer')
    expect(readRoundRecord(session.state, BASSINET)).toBe('day-laborer')
    finishRound(session)
    expect(readRoundRecord(session.state, BASSINET)).toBeUndefined()
    turn(session, session.state.currentPlayerIndex, 'grain-seeds')
    expect(readRoundRecord(session.state, BASSINET)).toBe('grain-seeds')
  })

  it.each([
    ['occupationHand', COWBOY, 'A132_Publican'],
    ['occupationHand', PATRIOT, 'A132_Publican'],
    ['minorHand', BASSINET, 'A050_MilkJug'],
  ] as const)('does not open a space its holder could not use: %s %s', (zone, card, other) => {
    const open = (held: string) => round(player => { player[zone] = [held] }).getActionAvailability(0)
    expect(open(card)).toEqual(open(other))
    expect(Object.values(open(card))).toContain(false)
  })

  it('shows the previous holder nothing after the card was passed on', () => {
    const session = round((_, state) => {
      Object.assign(state.players[1]!, { occupationHand: [COWBOY], minorHand: [MOONSHINE] })
    }, { players: 3 })
    turn(session, 0, 'day-laborer')
    passOn(session, 1)
    turn(session, 2, 'forest')
    expect(session.state.players[2]!.occupationHand).toContain(COWBOY)
    for (const seat of [0, 1]) expect(JSON.stringify(seenBy(session, seat))).not.toContain(COWBOY)
  })
})
