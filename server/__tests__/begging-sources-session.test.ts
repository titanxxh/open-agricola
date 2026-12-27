import { afterEach, describe, expect, it } from 'vitest'
import type { GameState, PlayerState } from '../../shared/contract/types'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import { anytime, anytimeIds, cardSession, disposeCardSessions, endRound, goodsOf, ok, type SingleCardSetup } from './_helpers/single-card-session'
import { option, turn, wholeRound, type Answer } from './_helpers/whole-round'

const BORROWER = 'CWM006_Borrower'
const ALMSHOUSE = 'CWM056_Almshouse'
const AQUAVIT = 'G055_Aquavit'
const MOONSHINE = 'B003_Moonshine'
const REPAY = BORROWER + '-repay'
const TWO_OCCUPATIONS = ['C094_StableCleaner', 'H125_Dockworker']
afterEach(disposeCardSessions)

const choose = (value: string): Answer => ({ playerIndex }, session) => session.resolveChoice(playerIndex, value)
const improvement = option('actions.improvement.name')
const round = (configure: (player: PlayerState, state: GameState) => void, setup: SingleCardSetup = {}) =>
  wholeRound({ round: 5, ...setup }, (player, state) => {
    for (const seat of state.players) {
      seat.resources.food = 20
      seat.occupationPlayed = [...TWO_OCCUPATIONS]
    }
    configure(player, state)
  })
const repayAll = (session: GameSession, response: SessionResponse): { repaid: number; left: SessionResponse } => {
  let left = response
  let repaid = 0
  while (anytimeIds(left).includes(REPAY)) {
    left = anytime(session, REPAY)
    repaid += 1
  }
  return { repaid, left }
}

const begging = (session: GameSession, seat = 0) => goodsOf(session.getState(), seat).begging
const playBorrower = (session: GameSession) => repayAll(session, ok(session.takeAction(0, 'lessons')))

describe('Borrower', () => {
  it('leaves a marker received from another card while Borrower was in hand', () => {
    const session = round(player => Object.assign(player, { occupationHand: [BORROWER], minorHand: [AQUAVIT] }))
    turn(session, 0, 'meeting-place', improvement)
    expect(goodsOf(session.getState())).toMatchObject({ food: 24, begging: 1 })
    turn(session, 1, 'day-laborer')
    const { repaid, left } = playBorrower(session)
    expect(repaid).toBe(2)
    expect(goodsOf(left).begging).toBe(1)
    expect(anytimeIds(left)).toContain(AQUAVIT)
  })

  it('returns both of its markers after the other marker was returned before the play', () => {
    const session = round(player => Object.assign(player, { occupationHand: [BORROWER], minorHand: [AQUAVIT] }))
    turn(session, 0, 'meeting-place', improvement)
    turn(session, 1, 'day-laborer')
    anytime(session, AQUAVIT)
    expect(begging(session)).toBe(0)
    const { repaid, left } = playBorrower(session)
    expect(repaid).toBe(2)
    expect(goodsOf(left).begging).toBe(0)
  })

  it('leaves the marker its new holder received before the pass', () => {
    const session = round((player, state) => {
      player.minorHand = [AQUAVIT]
      Object.assign(state.players[1]!, { occupationHand: [BORROWER], minorHand: [MOONSHINE] })
    }, { reveal: ['major-improvement'] })
    turn(session, 0, 'meeting-place', improvement)
    turn(session, 1, 'major-improvement', choose('pass'))
    expect(session.state.players[0]!.occupationHand).toContain(BORROWER)
    const { repaid, left } = playBorrower(session)
    expect(repaid).toBe(2)
    expect(goodsOf(left).begging).toBe(1)
  })

  it('returns markers from a feeding that happened while it was in hand', () => {
    const session = cardSession({ round: 4 }, player => { player.occupationHand = [BORROWER] })
    endRound(session)
    expect(begging(session)).toBe(4)
    session.state.players[0]!.resources.food = 20
    session.loadState(session.state)
    const { repaid, left } = playBorrower(session)
    expect(repaid).toBe(6)
    expect(goodsOf(left).begging).toBe(0)
  })

  it('treats markers of a retained game, received without a record, as returnable', () => {
    const session = round(player => {
      player.occupationHand = [BORROWER]
      player.resources.begging = 1
    })
    const { repaid, left } = playBorrower(session)
    expect(repaid).toBe(3)
    expect(goodsOf(left).begging).toBe(0)
  })
})

describe('Almshouse', () => {
  const harvest = (session: GameSession, food: number): string[] => {
    session.state.players[0]!.resources.food = food
    const discards: string[] = []
    endRound(session, ({ playerIndex, sourceCard, request }, current) => {
      discards.push(sourceCard ?? '')
      return current.resolveChoice(playerIndex, request.options!.find(entry => entry.value !== '__skip__')!.value)
    })
    return discards
  }

  it.each([
    { food: 4, received: 1, discards: [] },
    { food: 2, received: 3, discards: [ALMSHOUSE] },
  ])('offers only a feeding marker next to one from another card: $food food', ({ food, received, discards }) => {
    const session = round(player => {
      Object.assign(player, { minorHand: [AQUAVIT, ALMSHOUSE] })
      player.resources.reed = 1
    }, { round: 6, reveal: ['major-improvement'] })
    turn(session, 0, 'meeting-place', improvement, choose(AQUAVIT))
    turn(session, 1, 'day-laborer')
    turn(session, 0, 'major-improvement', choose(ALMSHOUSE))
    expect(session.state.players[0]!.minorPlayed).toEqual([AQUAVIT, ALMSHOUSE])
    expect(harvest(session, food)).toEqual(discards)
    expect(begging(session)).toBe(received - discards.length)
  })

  it('offers a marker from a harvest that happened while it was in hand', () => {
    const session = cardSession({ round: 4 }, player => {
      player.minorHand = [ALMSHOUSE]
      player.resources.reed = 1
    })
    endRound(session)
    expect(begging(session)).toBe(4)
    turn(session, 0, 'meeting-place', improvement)
    endRound(session)
    endRound(session)
    expect(session.state.round).toBe(7)
    expect(harvest(session, 4)).toEqual([ALMSHOUSE])
    expect(begging(session)).toBe(3)
  })
})
