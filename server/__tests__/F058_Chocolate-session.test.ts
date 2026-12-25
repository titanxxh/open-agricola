import { afterEach, describe, expect, it } from 'vitest'
import { playOccupation } from './_helpers/card-play-lifecycle'
import { cardSession, disposeCardSessions, endRound, goodsOf, playMinor, storedOn } from './_helpers/single-card-session'

const CARD_ID = 'F058_Chocolate'
afterEach(disposeCardSessions)

describe('F058 Chocolate', () => {
  const setup = (food: number) => cardSession({ round: 4 }, player => {
    player.minorPlayed = [CARD_ID]
    player.cardStates = { [CARD_ID]: { counters: { food } } }
    player.occupationPlayed = ['F099_Glutton']
    player.occupationHand = ['F106_Architect']
  })
  const play = (improvements: string[]) => playMinor(cardSession({}, player => {
    player.minorHand = [CARD_ID]
    player.improvements = improvements
  }), CARD_ID)

  it('positive: stores four food when played', () => {
    const response = play(['Major_Fireplace1'])
    expect(storedOn(response, CARD_ID, 'food')).toBe(4)
    expect(goodsOf(response).food).toBe(0)
  })

  it('positive: the stored food pays an occupation cost', () => {
    const response = playOccupation(setup(4), 'F106_Architect')
    expect(response.state.players[0]!.occupationPlayed).toContain('F106_Architect')
    expect(storedOn(response, CARD_ID, 'food')).toBe(3)
  })

  it('negative: the stored food cannot feed the family', () => {
    const response = endRound(setup(4))
    expect(storedOn(response, CARD_ID, 'food')).toBe(4)
    expect(goodsOf(response).begging).toBe(4)
  })

  it('negative: an empty card pays nothing, and a major improvement is required', () => {
    expect(setup(0).takeAction(0, 'lessons').ok).toBe(false)
    expect(play([]).state.players[0]!.minorHand).toContain(CARD_ID)
  })
})
