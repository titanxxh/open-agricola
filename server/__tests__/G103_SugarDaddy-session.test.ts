import { afterEach, describe, expect, it } from 'vitest'
import { playOccupation } from './_helpers/card-play-lifecycle'
import { cardSession, disposeCardSessions, goodsOf, offers, offersCard, pick } from './_helpers/single-card-session'

const CARD_ID = 'G103_SugarDaddy'
afterEach(disposeCardSessions)

describe('G103 Sugar Daddy', () => {
  const play = (houseType: 'clay' | 'stone', moor = false, played = false) => {
    const session = cardSession({ moor }, player => {
      player.houseType = houseType
      player.occupationPlayed = played ? [CARD_ID] : []
      player.occupationHand = [played ? 'F106_Architect' : CARD_ID]
      player.resources.food = 1
    })
    return { session, response: playOccupation(session, played ? 'F106_Architect' : CARD_ID) }
  }

  it.each([false, true])('positive: with a stone house an occupation (already in play: %s) gives the chosen good', played => {
    const { session, response } = play('stone', false, played)
    expect(offers(response)).toHaveLength(10)
    expect(goodsOf(pick(session, response, { gained: { vegetable: 1 } })).vegetable).toBe(1)
  })

  it.each(['horse', 'fuel'] as const)('positive: with Farmers of the Moor the good can be %s', good => {
    const { session, response } = play('stone', true)
    expect(goodsOf(pick(session, response, { gained: { [good]: 1 } }))[good]).toBe(1)
  })

  it('negative: with a clay house nothing is given', () => {
    const { response } = play('clay')
    expect(response.state.players[0]!.occupationPlayed).toContain(CARD_ID)
    expect(offersCard(response, CARD_ID)).toBe(false)
  })
})
