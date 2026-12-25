import { afterEach, describe, expect, it } from 'vitest'
import { cardSession, disposeCardSessions, field, goodsOf, graze, playMinor, use } from './_helpers/single-card-session'

const CARD_ID = 'G010_BonusRoom'
afterEach(disposeCardSessions)

describe('G010 Bonus Room', () => {
  const setup = (inPlay: boolean) => cardSession({ reveal: ['wish-children'] }, player => {
    if (inPlay) player.minorPlayed = [CARD_ID]
  })
  const play = (sheep: number, crop?: 'grain') => playMinor(cardSession({}, player => {
    player.minorHand = [CARD_ID]
    Object.assign(player.resources, { wood: 1, reed: 1, clay: 1 })
    graze(player, 'sheep', sheep)
    player.fields = [field(2, 4, crop)]
  }), CARD_ID)

  it('positive: gives room for a third person in a two-room house', () => {
    const response = use(setup(true), 'wish-children')
    expect(response.state.players[0]!.workers.filter(worker => worker.isActive)).toHaveLength(3)
  })

  it('positive: can be played with two animals, a pasture and a planted field', () => {
    const response = play(2, 'grain')
    expect(response.state.players[0]!.minorPlayed).toContain(CARD_ID)
    expect(goodsOf(response)).toMatchObject({ wood: 0, reed: 0, clay: 0 })
  })

  it('negative: without the card the family cannot grow', () => {
    expect(setup(false).takeAction(0, 'wish-children').ok).toBe(false)
  })

  it('negative: one animal, or an empty field, does not meet the prerequisite', () => {
    expect(play(1, 'grain').state.players[0]!.minorHand).toContain(CARD_ID)
    expect(play(2).state.players[0]!.minorHand).toContain(CARD_ID)
  })
})
