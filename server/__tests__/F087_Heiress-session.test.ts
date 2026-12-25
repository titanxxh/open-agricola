import { afterEach, describe, expect, it } from 'vitest'
import { cardSession, disposeCardSessions, endRound, goodsOf } from './_helpers/single-card-session'

const CARD_ID = 'F087_Heiress'
afterEach(disposeCardSessions)

describe('F087 Heiress', () => {
  type House = 'wood' | 'clay' | 'stone'
  const enterRound = (round: number, houseType: House, amount: number, inPlay = true) => {
    const session = cardSession({ round: round - 1 }, player => {
      player[inPlay ? 'occupationPlayed' : 'occupationHand'] = [CARD_ID]
      player.houseType = houseType
      Object.assign(player.resources, { [houseType]: amount, reed: 4, food: 10 })
    })
    let offered = false
    const response = endRound(session, interaction => {
      if (interaction.request.kind === 'farm-select') {
        expect(session.commitSelectionChoice(0, { rooms: [{ row: 0, col: 0 }, { row: 2, col: 1 }] }).ok).toBe(false)
        return session.commitSelectionChoice(0, { rooms: [{ row: 0, col: 0 }] })
      }
      offered = true
      expect(interaction.sourceCard).toBe(CARD_ID)
      return session.resolveChoice(0, interaction.request.options!.find(entry => entry.value !== '__skip__')!.value)
    })
    return { offered, rooms: response.state.players[0]!.rooms, left: goodsOf(response)[houseType] }
  }

  it.each([
    { round: 6, houseType: 'wood' as const, cost: 5 },
    { round: 10, houseType: 'clay' as const, cost: 4 },
    { round: 13, houseType: 'stone' as const, cost: 3 },
  ])('positive: before round $round a $houseType room costs $cost', ({ round, houseType, cost }) => {
    expect(enterRound(round, houseType, cost)).toEqual({ offered: true, rooms: 3, left: 0 })
  })

  it('negative: a second room is rejected although it could be paid', () => {
    expect(enterRound(6, 'wood', 10)).toEqual({ offered: true, rooms: 3, left: 5 })
  })

  it('negative: another house type, another round or the card in hand builds nothing', () => {
    expect(enterRound(6, 'clay', 5)).toEqual({ offered: false, rooms: 2, left: 5 })
    expect(enterRound(7, 'wood', 5)).toEqual({ offered: false, rooms: 2, left: 5 })
    expect(enterRound(6, 'wood', 5, false)).toEqual({ offered: false, rooms: 2, left: 5 })
  })
})
