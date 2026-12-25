import { afterEach, describe, expect, it } from 'vitest'
import { cardSession, disposeCardSessions, endRound, goodsOf, playMinor } from './_helpers/single-card-session'

const CARD_ID = 'F053_Fruitcake'
afterEach(disposeCardSessions)

describe('F053 Fruitcake', () => {
  const play = () => {
    const session = cardSession({ round: 4 }, player => {
      player.minorHand = [CARD_ID]
      player.occupationPlayed = ['F106_Architect', 'F099_Glutton']
      Object.assign(player.resources, { grain: 1, food: 10 })
    })
    expect(playMinor(session, CARD_ID).state.players[0]!.minorPlayed).toContain(CARD_ID)
    return session
  }

  it('positive: in the next harvest two people need one food each', () => {
    expect(goodsOf(endRound(play())).food).toBe(10 - 2)
  })

  it('negative: the harvest after that is fed in full', () => {
    const session = play()
    endRound(session)
    session.state.round = 7
    expect(goodsOf(endRound(session)).food).toBe(10 - 2 - 4)
  })

  it('negative: an opponent feeds in full', () => {
    const session = play()
    session.state.players[1]!.resources.food = 10
    expect(goodsOf(endRound(session), 1).food).toBe(6)
  })
})
