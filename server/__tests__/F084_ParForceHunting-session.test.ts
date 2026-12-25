import { afterEach, describe, expect, it } from 'vitest'
import { cardSession, disposeCardSessions, endRound, goodsOf, playMinor } from './_helpers/single-card-session'

const CARD_ID = 'F084_ParForceHunting'
afterEach(disposeCardSessions)

describe('F084 Par Force Hunting', () => {
  const played = (round = 1) => {
    const session = cardSession({ round }, player => {
      player.minorHand = [CARD_ID]
      Object.assign(player.resources, { wood: 2, food: 10 })
    })
    expect(playMinor(session, CARD_ID).state.players[0]!.minorPlayed).toContain(CARD_ID)
    return session
  }
  const enterRound = (round: number, choice: 'accept' | 'skip') => {
    const session = played()
    session.state.round = round - 1
    let offered = false
    const response = endRound(session, interaction => {
      offered = true
      const option = interaction.request.options!.find(entry => (entry.value === '__skip__') === (choice === 'skip'))
      return session.resolveChoice(0, option!.value)
    })
    return { offered, goods: goodsOf(response) }
  }

  it('positive: at the start of the round four later the boar costs one food', () => {
    expect(enterRound(5, 'accept')).toMatchObject({ offered: true, goods: { boar: 1, food: 10 - 4 - 1 } })
  })

  it('positive: at the start of the round seven later a boar is offered as well', () => {
    expect(enterRound(8, 'accept')).toMatchObject({ offered: true, goods: { boar: 1 } })
  })

  it('negative: declining, or any other round, gives no boar', () => {
    expect(enterRound(5, 'skip')).toMatchObject({ offered: true, goods: { boar: 0, food: 6 } })
    expect(enterRound(4, 'accept')).toMatchObject({ offered: false, goods: { boar: 0, food: 10 } })
  })
})
