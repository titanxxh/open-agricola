import { afterEach, describe, expect, it } from 'vitest'
import { autoAdvanceRoundEnd } from './_helpers/round-end'
import { accept, cardSession, disposeCardSessions, goodsOf, nextTurn, ok, use } from './_helpers/single-card-session'

const CARD_ID = 'H112_Returnee'
afterEach(disposeCardSessions)

describe('H112 Returnee', () => {
  const firstRound = () => {
    const session = cardSession({}, player => { player.occupationPlayed = [CARD_ID] })
    let response = use(session, 'fishing')
    response = nextTurn(session, response, 'clay-pit')
    response = nextTurn(session, response, 'reed-bank')
    response = nextTurn(session, response, 'forest')
    const ended = autoAdvanceRoundEnd(session, { initialResponse: response })
    expect(ended.state.round).toBe(2)
    expect(goodsOf(ended)).toMatchObject({ food: 1, reed: 1, grain: 0 })
    return session
  }

  it('positive: using the last space of the previous round again gives the grain', () => {
    expect(goodsOf(use(firstRound(), 'reed-bank')).grain).toBe(1)
  })

  it('negative: another space gives nothing', () => {
    expect(goodsOf(use(firstRound(), 'fishing')).grain).toBe(0)
  })

  it.each([
    { space: 'lessons', grain: 1 },
    { space: 'day-laborer', grain: 0 },
  ])('positive: a linked use counts as the last space, so $space gives $grain grain next round', ({ space, grain }) => {
    const session = cardSession({}, player => {
      player.occupationPlayed = [CARD_ID]
      player.minorPlayed = ['C023_JobContract']
      player.occupationHand = ['F106_Architect', 'F099_Glutton']
      player.resources.food = 5
    })
    const opponentTurn = nextTurn(session, use(session, 'fishing'), 'clay-pit')
    accept(session, nextTurn(session, opponentTurn, 'day-laborer'))
    const last = nextTurn(session, ok(session.resolveChoice(0, 'F106_Architect')), 'forest')
    expect(autoAdvanceRoundEnd(session, { initialResponse: last }).state.round).toBe(2)
    expect(goodsOf(use(session, space)).grain).toBe(grain)
  })

  it.each([
    { space: 'lessons', grain: 1 },
    { space: 'fishing', grain: 0 },
  ])('positive: the Lessons space it was played on is the last space, so $space gives $grain grain next round', ({ space, grain }) => {
    const session = cardSession({}, player => {
      player.occupationHand = [CARD_ID, 'F099_Glutton']
      player.resources.food = 5
    })
    const opponentTurn = nextTurn(session, use(session, 'fishing'), 'clay-pit')
    nextTurn(session, opponentTurn, 'lessons')
    const last = nextTurn(session, ok(session.resolveChoice(0, CARD_ID)), 'forest')
    expect(last.state.players[0]!.occupationPlayed).toEqual([CARD_ID])
    expect(autoAdvanceRoundEnd(session, { initialResponse: last }).state.round).toBe(2)
    expect(goodsOf(use(session, space)).grain).toBe(grain)
  })

  it('negative: an opponent using the space does not get the grain', () => {
    const session = firstRound()
    const response = nextTurn(session, use(session, 'fishing'), 'reed-bank')
    expect([0, 1].map(seat => goodsOf(response, seat).grain)).toEqual([0, 0])
  })
})
