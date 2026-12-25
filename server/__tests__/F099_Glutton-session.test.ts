import { afterEach, describe, expect, it } from 'vitest'
import { bonusPointsOn, cardSession, disposeCardSessions, endRound, goodsOf } from './_helpers/single-card-session'

const CARD_ID = 'F099_Glutton'
afterEach(disposeCardSessions)

describe('F099 Glutton', () => {
  const harvest = (round: number, food: number, points: number) => {
    const session = cardSession({ round }, player => {
      player.occupationPlayed = [CARD_ID]
      player.resources.food = food
    })
    let choices = 0
    const response = endRound(session, interaction => {
      const options = interaction.request.options!.filter(option => option.value !== '__skip__')
      choices = options.length
      return session.resolveChoice(0, points === 0 ? '__skip__' : options[points - 1]!.value)
    })
    return { choices, food: goodsOf(response).food, points: bonusPointsOn(response, CARD_ID) }
  }

  it('positive: after feeding in the last harvest two points cost six food', () => {
    expect(harvest(14, 12, 2)).toEqual({ choices: 2, food: 2, points: 2 })
  })

  it('positive: at most six points are for sale', () => {
    expect(harvest(14, 40, 6)).toEqual({ choices: 6, food: 40 - 4 - 18, points: 6 })
  })

  it('negative: declining, an earlier harvest or too little food buys nothing', () => {
    expect(harvest(14, 12, 0)).toEqual({ choices: 2, food: 8, points: 0 })
    expect(harvest(13, 12, 1)).toEqual({ choices: 0, food: 8, points: 0 })
    expect(harvest(14, 6, 1)).toEqual({ choices: 0, food: 2, points: 0 })
  })
})
