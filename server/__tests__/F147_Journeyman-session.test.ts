import { afterEach, describe, expect, it } from 'vitest'
import { cardSession, disposeCardSessions, endRound, goodsOf } from './_helpers/single-card-session'

const CARD_ID = 'F147_Journeyman'
afterEach(disposeCardSessions)

describe('F147 Journeyman', () => {
  const nextRound = (houseType: 'clay' | 'stone', food: number, animal?: 'sheep' | 'boar' | 'cattle') => {
    const session = cardSession({ players: 3 }, player => {
      player.occupationPlayed = [CARD_ID]
      player.houseType = houseType
      player.resources.food = food
    })
    let offered = false
    const response = endRound(session, interaction => {
      offered = true
      const options = interaction.request.options!
      const option = animal
        ? options.find(entry => entry.effectPreview?.resourcesGained?.[animal] === 1) ?? options.find(entry => entry.value !== '__skip__')
        : options.find(entry => entry.value === '__skip__')
      return session.resolveChoice(0, option!.value)
    })
    const { sheep, boar, cattle, food: left } = goodsOf(response)
    return { offered, sheep, boar, cattle, food: left }
  }

  it.each(['sheep', 'boar', 'cattle'] as const)('positive: with a stone house one food buys one %s at the start of the round', animal => {
    expect(nextRound('stone', 2, animal)).toEqual({ offered: true, sheep: 0, boar: 0, cattle: 0, food: 1, [animal]: 1 })
  })

  it('negative: declining, a clay house or no food buys nothing', () => {
    expect(nextRound('stone', 2)).toEqual({ offered: true, sheep: 0, boar: 0, cattle: 0, food: 2 })
    expect(nextRound('clay', 2, 'sheep')).toEqual({ offered: false, sheep: 0, boar: 0, cattle: 0, food: 2 })
    expect(nextRound('stone', 0, 'sheep')).toEqual({ offered: false, sheep: 0, boar: 0, cattle: 0, food: 0 })
  })
})
