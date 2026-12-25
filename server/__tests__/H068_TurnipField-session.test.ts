import { afterEach, describe, expect, it } from 'vitest'
import { deriveVirtualTileCol } from '../../shared/cards/helpers/card-field'
import { accept, cardSession, disposeCardSessions, goodsOf, offersCard, playMinor, select } from './_helpers/single-card-session'

const CARD_ID = 'H068_TurnipField'
const COL = deriveVirtualTileCol(CARD_ID, 0)
afterEach(disposeCardSessions)

describe('H068 Turnip Field', () => {
  const play = (goods: { grain?: number; vegetable?: number }) => {
    const session = cardSession({}, player => {
      player.minorHand = [CARD_ID]
      player.occupationPlayed = ['F106_Architect', 'F099_Glutton', 'F104_Oceanographer']
      Object.assign(player.resources, { food: 1, ...goods })
    })
    return { session, response: playMinor(session, CARD_ID) }
  }

  it('positive: playing it offers a Sow action that plants a vegetable on the card', () => {
    const { session, response } = play({ vegetable: 1 })
    const sown = select(session, accept(session, response), { crops: [{ row: -1, col: COL, crop: 'vegetable' }] })
    expect(goodsOf(sown)).toMatchObject({ vegetable: 0, food: 0 })
    expect(JSON.stringify(sown.state.players[0]!.cardStates[CARD_ID])).toContain('vegetable')
  })

  it('negative: grain cannot be planted on the card', () => {
    const { session, response } = play({ grain: 1, vegetable: 1 })
    accept(session, response)
    expect(session.commitSelectionChoice(0, { crops: [{ row: -1, col: COL, crop: 'grain' }] }).ok).toBe(false)
  })

  it('negative: without a vegetable no Sow action is offered', () => {
    const { response } = play({ grain: 1 })
    expect(response.state.players[0]!.minorPlayed).toContain(CARD_ID)
    expect(offersCard(response, CARD_ID)).toBe(false)
  })
})
