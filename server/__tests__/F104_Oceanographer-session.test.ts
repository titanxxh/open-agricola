import { afterEach, describe, expect, it } from 'vitest'
import { playOccupation } from './_helpers/card-play-lifecycle'
import { accept, cardSession, disposeCardSessions, goodsOf, offersCard, select, skip, stackOn, use } from './_helpers/single-card-session'

const CARD_ID = 'F104_Oceanographer'
afterEach(disposeCardSessions)

describe('F104 Oceanographer', () => {
  const PILE = ['vegetable', 'stone', 'grain', 'clay', 'wood']
  const plow = (seat = 0, stack = PILE) => {
    const session = cardSession({}, (player, state) => {
      state.currentPlayerIndex = seat
      player.occupationPlayed = [CARD_ID]
      player.cardStates = { [CARD_ID]: { stack: [...stack] } }
    })
    return { session, response: select(session, use(session, 'farmland', seat), { tile: { row: 0, col: 1 } }) }
  }

  it('positive: playing it builds the pile from vegetable to wood', () => {
    expect(stackOn(playOccupation(cardSession({}, player => { player.occupationHand = [CARD_ID] }), CARD_ID), CARD_ID)).toEqual(PILE)
  })

  it('positive: plowing one field can take the top good', () => {
    const { session, response } = plow()
    const taken = accept(session, response)
    expect(goodsOf(taken)).toMatchObject({ wood: 1, clay: 0 })
    expect(stackOn(taken, CARD_ID)).toEqual(PILE.slice(0, 4))
  })

  it('negative: declining keeps the pile', () => {
    const { session, response } = plow()
    expect(stackOn(skip(session, response), CARD_ID)).toEqual(PILE)
  })

  it('negative: an opponent\'s plowing and an empty pile offer nothing', () => {
    expect(offersCard(plow(1).response, CARD_ID)).toBe(false)
    expect(offersCard(plow(0, []).response, CARD_ID)).toBe(false)
  })
})
