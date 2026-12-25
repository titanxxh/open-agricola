import { afterEach, describe, expect, it } from 'vitest'
import { playImprovement } from './_helpers/card-play-lifecycle'
import { accept, cardSession, disposeCardSessions, goodsOf, offersCard, settle, skip } from './_helpers/single-card-session'

const CARD_ID = 'H143_StoneAcquisitor'
afterEach(disposeCardSessions)

describe('H143 Stone Acquisitor', () => {
  const build = (players: number, improvement: string, seat = 1, food = 2) => {
    const session = cardSession({ players, reveal: ['major-improvement'] }, (player, state) => {
      state.currentPlayerIndex = seat
      player.occupationPlayed = [CARD_ID]
      player.resources.food = food
      Object.assign(state.players[seat]!.resources, { wood: 1, stone: 3, clay: 2 })
    })
    return { session, response: settle(session, playImprovement(session, improvement, 'major-improvement', seat)) }
  }

  it('positive: another player paying stone for the Well sells one stone for one food', () => {
    const { session, response } = build(4, 'Major_Well')
    expect(goodsOf(accept(session, response))).toMatchObject({ stone: 1, food: 1 })
  })

  it('positive: with three players the stone is free', () => {
    expect(goodsOf(build(3, 'Major_Well').response)).toMatchObject({ stone: 1, food: 2 })
  })

  it('negative: declining, no food or an improvement without stone gives nothing', () => {
    const { session, response } = build(4, 'Major_Well')
    expect(goodsOf(skip(session, response))).toMatchObject({ stone: 0, food: 2 })
    expect(offersCard(build(4, 'Major_Well', 1, 0).response, CARD_ID)).toBe(false)
    expect(goodsOf(build(3, 'Major_Fireplace1').response).stone).toBe(0)
  })

  it('negative: the owner\'s own payment gives nothing', () => {
    const { response } = build(3, 'Major_Well', 0)
    expect(response.state.players[0]!.improvements).toContain('Major_Well')
    expect(goodsOf(response).stone).toBe(0)
  })
})
