import { afterEach, describe, expect, it } from 'vitest'
import { cardSession, disposeCardSessions, endRound, goodsOf } from './_helpers/single-card-session'

const CARD_ID = 'H108_Housekeeper'
afterEach(disposeCardSessions)

describe('H108 Housekeeper', () => {
  const returnHome = (rooms: number, houseType: 'wood' | 'clay', grain: number, choice: 'accept' | 'skip' = 'accept') => {
    const session = cardSession({}, player => {
      player.occupationPlayed = [CARD_ID]
      player.houseType = houseType
      if (rooms === 3) player.roomTiles.push({ row: 0, col: 0 })
      player.rooms = rooms
      player.resources.grain = grain
    })
    let offered = false
    const response = endRound(session, interaction => {
      offered = true
      const option = interaction.request.options!.find(entry => (entry.value === '__skip__') === (choice === 'skip'))
      return session.resolveChoice(0, option!.value)
    })
    const { food, grain: left } = goodsOf(response)
    return { offered, food, grain: left }
  }

  it('positive: two rooms give one food', () => {
    expect(returnHome(2, 'clay', 1)).toEqual({ offered: false, food: 1, grain: 1 })
  })

  it('positive: three wooden rooms exchange exactly one grain for three food', () => {
    expect(returnHome(3, 'wood', 2)).toEqual({ offered: true, food: 3, grain: 1 })
  })

  it('negative: declining, no grain or three clay rooms give nothing', () => {
    expect(returnHome(3, 'wood', 1, 'skip')).toEqual({ offered: true, food: 0, grain: 1 })
    expect(returnHome(3, 'wood', 0)).toEqual({ offered: false, food: 0, grain: 0 })
    expect(returnHome(3, 'clay', 1)).toEqual({ offered: false, food: 0, grain: 1 })
  })
})
