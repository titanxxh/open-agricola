import { afterEach, describe, expect, it } from 'vitest'
import { playOccupation } from './_helpers/card-play-lifecycle'
import { cardSession, disposeCardSessions, goodsOf, offers, offersCard, pick, skip } from './_helpers/single-card-session'

const CARD_ID = 'G164_PolymorphMaster'
afterEach(disposeCardSessions)

describe('G164 Polymorph Master', () => {
  const play = (wood: number) => {
    const session = cardSession({ players: 4 }, player => {
      player.occupationHand = [CARD_ID]
      player.resources.wood = wood
    })
    return { session, response: playOccupation(session, CARD_ID) }
  }

  it('positive: exchanges the chosen amount of wood for as many sheep', () => {
    const { session, response } = play(3)
    expect(goodsOf(pick(session, response, { paid: { wood: 2 } }))).toMatchObject({ wood: 1, sheep: 2 })
  })

  it('positive: offers at most six', () => {
    const { response } = play(8)
    expect(offers(response).flatMap(offer => offer.paid?.wood ?? [])).toEqual([1, 2, 3, 4, 5, 6])
  })

  it('negative: declining, or no wood, exchanges nothing', () => {
    const { session, response } = play(2)
    expect(goodsOf(skip(session, response))).toMatchObject({ wood: 2, sheep: 0 })
    expect(offersCard(play(0).response, CARD_ID)).toBe(false)
  })
})
