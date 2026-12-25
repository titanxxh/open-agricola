import { afterEach, describe, expect, it } from 'vitest'
import { cardSession, disposeCardSessions, goodsOf, use } from './_helpers/single-card-session'

const CARD_ID = 'H123_TrainedRenovator'
afterEach(disposeCardSessions)

describe('H123 Trained Renovator', () => {
  const setup = (houseType: 'wood' | 'clay', goods: { clay?: number; stone?: number }, inPlay = true) => cardSession({ reveal: ['house-redevelopment'] }, player => {
    player[inPlay ? 'occupationPlayed' : 'occupationHand'] = [CARD_ID]
    player.houseType = houseType
    player.roomTiles.push({ row: 0, col: 0 })
    player.rooms = 3
    Object.assign(player.resources, { reed: 1, ...goods })
  })

  it.each([
    { from: 'wood' as const, to: 'clay' as const },
    { from: 'clay' as const, to: 'stone' as const },
  ])('positive: renovating three rooms to $to costs one instead of three', ({ from, to }) => {
    const response = use(setup(from, { [to]: 1 }), 'house-redevelopment')
    expect(response.state.players[0]!.houseType).toBe(to)
    expect(goodsOf(response)).toMatchObject({ [to]: 0, reed: 0 })
  })

  it('negative: without clay, or without the card in play, one clay is not enough', () => {
    expect(setup('wood', {}).takeAction(0, 'house-redevelopment').ok).toBe(false)
    expect(setup('wood', { clay: 1 }, false).takeAction(0, 'house-redevelopment').ok).toBe(false)
  })
})
