import { afterEach, describe, expect, it } from 'vitest'
import { accept, bake, cardSession, disposeCardSessions, goodsOf, offersCard, playMinor, select, skip, use } from './_helpers/single-card-session'

const CARD_ID = 'G018_PlowmansLunch'
afterEach(disposeCardSessions)

describe('G018 Plowmans Lunch', () => {
  const baked = (food = 0) => {
    const session = cardSession({ reveal: ['grain-utilization'] }, player => {
      player.minorPlayed = [CARD_ID, 'G057_MasterOven']
      Object.assign(player.resources, { grain: 1, food })
    })
    return { session, response: bake(session, { G057_MasterOven: 1 }) }
  }

  it('positive: after a bake one food plows one field', () => {
    const { session, response } = baked()
    const plowed = select(session, accept(session, response), { tile: { row: 0, col: 1 } })
    expect(plowed.state.players[0]!.fields).toHaveLength(1)
    expect(goodsOf(plowed)).toMatchObject({ grain: 0, food: 4 })
  })

  it('negative: declining plows nothing', () => {
    const { session, response } = baked()
    const declined = skip(session, response)
    expect(declined.state.players[0]!.fields).toHaveLength(0)
    expect(goodsOf(declined).food).toBe(5)
  })

  it('negative: an action without a bake offers nothing', () => {
    expect(offersCard(use(cardSession({}, player => {
      player.minorPlayed = [CARD_ID, 'G057_MasterOven']
      player.resources.food = 2
    }), 'grain-seeds'), CARD_ID)).toBe(false)
  })

  it.each([{ grain: 2, vegetable: 0 }, { grain: 0, vegetable: 1 }])('positive: costs $vegetable vegetable or $grain grain', goods => {
    const response = playMinor(cardSession({}, player => {
      player.minorHand = [CARD_ID]
      Object.assign(player.resources, goods)
    }), CARD_ID)
    expect(response.state.players[0]!.minorPlayed).toContain(CARD_ID)
    expect(goodsOf(response)).toMatchObject({ grain: 0, vegetable: 0 })
  })
})
