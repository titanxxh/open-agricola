import { afterEach, describe, expect, it } from 'vitest'
import { accept, cardSession, disposeCardSessions, goodsOf, graze, offers, offersCard, ok, settle, skip, use } from './_helpers/single-card-session'

const CARD_ID = 'G084_OysterRecipe'
afterEach(disposeCardSessions)

describe('G084 Oyster Recipe', () => {
  const setup = (sheep: number) => cardSession({}, player => {
    player.minorPlayed = [CARD_ID]
    graze(player, 'sheep', sheep)
  })

  it('positive: Fishing also breeds one type of animal', () => {
    const session = setup(2)
    expect(goodsOf(accept(session, use(session, 'fishing')))).toMatchObject({ sheep: 3, food: 1 })
  })

  it('positive: with two types only the chosen one breeds', () => {
    const session = cardSession({}, player => {
      player.minorPlayed = [CARD_ID]
      graze(player, 'sheep', 2)
      player.pastures.push({ id: 'boar-pasture', tiles: [{ row: 2, col: 3 }, { row: 2, col: 4 }], animalType: 'boar', animalCount: 2 })
      player.resources.boar = 2
    })
    const offer = use(session, 'fishing')
    expect(offers(offer)).toHaveLength(3)
    expect(goodsOf(settle(session, ok(session.resolveChoice(0, offers(offer)[1]!.value))))).toMatchObject({ sheep: 2, boar: 3 })
  })

  it('negative: declining, a single sheep or another space breeds nothing', () => {
    const session = setup(2)
    expect(goodsOf(skip(session, use(session, 'fishing'))).sheep).toBe(2)
    expect(offersCard(use(setup(1), 'fishing'), CARD_ID)).toBe(false)
    expect(offersCard(use(setup(2), 'reed-bank'), CARD_ID)).toBe(false)
  })
})
