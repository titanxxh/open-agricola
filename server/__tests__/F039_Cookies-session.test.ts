import { afterEach, describe, expect, it } from 'vitest'
import { bonusScore } from './_helpers/card-play-lifecycle'
import { accept, bake, cardSession, disposeCardSessions, goodsOf, offersCard, ok, select, skip } from './_helpers/single-card-session'

const CARD_ID = 'F039_Cookies'
const ROOMS = [{ row: 2, col: 0 }, { row: 1, col: 0 }]
afterEach(disposeCardSessions)

describe('F039 Cookies', () => {
  const setup = (food: number) => cardSession({ reveal: ['grain-utilization'] }, player => {
    player.minorPlayed = [CARD_ID, 'G057_MasterOven']
    Object.assign(player.resources, { grain: 3, food })
  })

  it('positive: baking two grain places up to two food in rooms, each worth a point', () => {
    const session = setup(0)
    const offer = bake(session, { G057_MasterOven: 2 })
    expect(offersCard(offer, CARD_ID)).toBe(true)
    const response = select(session, accept(session, offer), { positions: ROOMS })
    expect(goodsOf(response)).toMatchObject({ food: 8, grain: 1 })
    expect(bonusScore(response, CARD_ID)).toBe(2)
  })

  it('positive: baking one grain places at most one food', () => {
    const session = setup(5)
    accept(session, bake(session, { G057_MasterOven: 1 }))
    expect(session.commitSelectionChoice(0, { positions: ROOMS }).ok).toBe(false)
    const response = ok(session.commitSelectionChoice(0, { positions: ROOMS.slice(0, 1) }))
    expect(goodsOf(response).food).toBe(9)
    expect(bonusScore(response, CARD_ID)).toBe(1)
  })

  it('negative: declining, or an opponent\'s bake, places nothing', () => {
    const session = setup(0)
    const response = skip(session, bake(session, { G057_MasterOven: 2 }))
    expect(goodsOf(response).food).toBe(10)
    expect(bonusScore(response, CARD_ID)).toBe(0)

    const opponent = bake(cardSession({ reveal: ['grain-utilization'] }, (player, state) => {
      state.currentPlayerIndex = 1
      player.minorPlayed = [CARD_ID]
      player.resources.food = 2
      state.players[1]!.minorPlayed = ['G057_MasterOven']
      state.players[1]!.resources.grain = 1
    }), { G057_MasterOven: 1 }, 1)
    expect(offersCard(opponent, CARD_ID)).toBe(false)
    expect(goodsOf(opponent).food).toBe(2)
  })
})
