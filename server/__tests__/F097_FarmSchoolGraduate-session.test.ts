import { afterEach, describe, expect, it } from 'vitest'
import { playOccupation } from './_helpers/card-play-lifecycle'
import { cardSession, disposeCardSessions, endRound, goodsOf } from './_helpers/single-card-session'

const CARD_ID = 'F097_FarmSchoolGraduate'
afterEach(disposeCardSessions)

describe('F097 Farm School Graduate', () => {
  const HAND = 'F106_Architect'
  const setup = (food: number) => cardSession({ round: 4 }, player => {
    player.occupationPlayed = [CARD_ID]
    player.occupationHand = [HAND]
    player.resources.food = food
  })
  const harvest = (choice: 'accept' | 'skip', food: number) => {
    const session = setup(food)
    return endRound(session, interaction => {
      const option = interaction.request.options!.find(entry => (entry.value === '__skip__') === (choice === 'skip'))
      return session.resolveChoice(0, option!.value)
    })
  }

  it('positive: at the start of the harvest two food play an occupation', () => {
    const response = harvest('accept', 10)
    expect(response.state.players[0]!.occupationPlayed).toEqual([CARD_ID, HAND])
    expect(goodsOf(response).food).toBe(10 - 2 - 4)
  })

  it('positive: can be played as the first occupation', () => {
    const response = playOccupation(cardSession({}, player => { player.occupationHand = [CARD_ID] }), CARD_ID)
    expect(response.state.players[0]!.occupationPlayed).toEqual([CARD_ID])
  })

  it('negative: cannot be played as the second occupation', () => {
    const response = cardSession({}, player => {
      player.occupationPlayed = [HAND]
      player.occupationHand = [CARD_ID]
      player.resources.food = 1
    }).takeAction(0, 'lessons')
    expect(response.ok).toBe(false)
    expect(response.state.players[0]!.occupationHand).toContain(CARD_ID)
  })

  it('negative: Lessons is closed to the owner but not to an opponent', () => {
    expect(setup(10).takeAction(0, 'lessons').ok).toBe(false)
    const opponent = cardSession({}, (player, state) => {
      state.currentPlayerIndex = 1
      player.occupationPlayed = [CARD_ID]
      state.players[1]!.occupationHand = [HAND]
    })
    expect(playOccupation(opponent, HAND, 1).state.players[1]!.occupationPlayed).toContain(HAND)
  })

  it('negative: declining, or one food, plays nothing', () => {
    expect(harvest('skip', 10).state.players[0]!.occupationHand).toContain(HAND)
    expect(harvest('accept', 1).state.players[0]!.occupationHand).toContain(HAND)
  })
})
