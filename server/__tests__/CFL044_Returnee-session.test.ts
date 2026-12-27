import { afterEach, describe, expect, it } from 'vitest'
import { autoAdvanceRoundEnd } from './_helpers/round-end'
import { flOptions } from './_helpers/classic-fl'
import { accept, cardSession, disposeCardSessions, goodsOf, nextTurn, ok, settle, stock, use } from './_helpers/single-card-session'

const CARD_ID = 'CFL044_Returnee'
afterEach(disposeCardSessions)

describe('CFL044 Returnee', () => {
  const firstRound = () => {
    const session = cardSession({}, player => { player.occupationPlayed = [CARD_ID] })
    let response = use(session, 'fishing')
    response = nextTurn(session, response, 'clay-pit')
    response = nextTurn(session, response, 'reed-bank')
    response = nextTurn(session, response, 'forest')
    expect(autoAdvanceRoundEnd(session, { initialResponse: response }).state.round).toBe(2)
    return session
  }

  it.each([
    { space: 'reed-bank', grain: 1 },
    { space: 'fishing', grain: 0 },
  ])('after ordinary placements ending on Reed Bank, $space gives $grain grain next round', ({ space, grain }) => {
    expect(goodsOf(use(firstRound(), space)).grain).toBe(grain)
  })

  it('an opponent using the space does not get the grain', () => {
    const session = firstRound()
    const response = nextTurn(session, use(session, 'fishing'), 'reed-bank')
    expect([0, 1].map(seat => goodsOf(response, seat).grain)).toEqual([0, 0])
  })

  it.each([
    { space: 'lessons', grain: 1 },
    { space: 'day-laborer', grain: 0 },
  ])('Lessons linked after Day Laborer is the last space, so $space gives $grain grain next round', ({ space, grain }) => {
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
    session.loadState(session.getState().state)
    expect(goodsOf(use(session, space)).grain).toBe(grain)
  })

  it.each([
    { space: 'lessons', grain: 1 },
    { space: 'fishing', grain: 0 },
  ])('the Lessons space it was played on is the last space, so $space gives $grain grain next round', ({ space, grain }) => {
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

  it.each([
    { space: 'clay-pit', grain: 1 },
    { space: 'forest', grain: 0 },
  ])('the second space of Wooden Draisine is the last space, so $space gives $grain grain next round', ({ space, grain }) => {
    const session = cardSession({}, (player, state) => {
      player.occupationPlayed = [CARD_ID]
      player.minorPlayed = ['CFL008_WoodenDraisine']
      stock(state, 'forest', { wood: 5 })
      stock(state, 'clay-pit', { clay: 4 })
    })
    const opponentTurn = nextTurn(session, use(session, 'fishing'), 'day-laborer')
    const menu = nextTurn(session, opponentTurn, 'forest')
    const draisine = flOptions(menu).find(option => option.sourceCard === 'CFL008_WoodenDraisine')
    expect(draisine, JSON.stringify(menu.interaction)).toBeDefined()
    const last = nextTurn(session, settle(session, ok(session.resolveChoice(0, draisine!.value))), 'grain-seeds')
    expect(goodsOf(last)).toMatchObject({ wood: 3, clay: 2 })
    expect(autoAdvanceRoundEnd(session, { initialResponse: last }).state.round).toBe(2)
    let response = ok(session.takeAction(0, space))
    if (goodsOf(response).grain === 0 && flOptions(response).length > 1) {
      response = ok(session.resolveChoice(0, flOptions(response).find(option => option.sourceCard !== 'CFL008_WoodenDraisine')!.value))
    }
    expect(goodsOf(response).grain).toBe(grain)
  })
})
