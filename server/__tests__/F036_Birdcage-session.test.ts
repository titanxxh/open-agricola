import { afterEach, describe, expect, it } from 'vitest'
import { bonusScore } from './_helpers/card-play-lifecycle'
import { cardSession, disposeCardSessions, endRound, goodsOf, storedOn, use } from './_helpers/single-card-session'

const CARD_ID = 'F036_Birdcage'
afterEach(disposeCardSessions)

describe('F036 Birdcage', () => {
  const harvest = (choice: 'accept' | 'skip', round = 4) => {
    const session = cardSession({ round }, player => {
      player.minorPlayed = [CARD_ID]
      player.resources.food = 10
    })
    return endRound(session, interaction => {
      expect(interaction.sourceCard).toBe(CARD_ID)
      const option = interaction.request.options!.find(entry => (entry.value === '__skip__') === (choice === 'skip'))
      return session.resolveChoice(0, option!.value)
    })
  }

  it('positive: moves one food onto the card in the harvest and scores it', () => {
    const response = harvest('accept')
    expect(goodsOf(response).food).toBe(5)
    expect(storedOn(response, CARD_ID, 'food')).toBe(1)
    expect(bonusScore(response, CARD_ID)).toBe(1)
  })

  it('negative: declining, or a round without a harvest, stores nothing', () => {
    expect(storedOn(harvest('skip'), CARD_ID, 'food')).toBe(0)
    expect(storedOn(harvest('accept', 2), CARD_ID, 'food')).toBe(0)
  })

  it.each([{ inPlay: true, sheep: 0 }, { inPlay: false, sheep: 1 }])('negative: with the card in play=$inPlay the house keeps $sheep sheep', ({ inPlay, sheep }) => {
    const response = use(cardSession({ reveal: ['sheep-market'] }, player => {
      player[inPlay ? 'minorPlayed' : 'minorHand'] = [CARD_ID]
      player.pastures = []
    }), 'sheep-market')
    expect(goodsOf(response).sheep).toBe(sheep)
  })
})
