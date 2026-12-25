import { afterEach, describe, expect, it } from 'vitest'
import { accept, cardSession, disposeCardSessions, offers, ok, playMinor, scheduled } from './_helpers/single-card-session'

const CARD_ID = 'G045_OvergrownPond'
afterEach(disposeCardSessions)

describe('G045 Overgrown Pond', () => {
  const OCCUPATIONS = ['F106_Architect', 'F099_Glutton', 'F104_Oceanographer']
  const play = (round: number, occupations = OCCUPATIONS) => {
    const session = cardSession({ round }, player => {
      player.minorHand = [CARD_ID]
      player.occupationPlayed = occupations
    })
    return { session, response: playMinor(session, CARD_ID) }
  }

  it.each([
    { first: 'wood', index: 0, goods: ['wood', 'food', 'wood', 'food'] },
    { first: 'food', index: 1, goods: ['food', 'wood', 'food', 'wood'] },
  ])('positive: alternates the two goods starting with $first', ({ index, goods }) => {
    const { session, response } = play(3)
    const placed = ok(session.resolveChoice(0, offers(response)[index]!.value))
    expect(scheduled(placed, CARD_ID)).toEqual(goods.map((good, offset) => [4 + offset, { [good]: 1 }]))
  })

  it('positive: stops at the last round space', () => {
    const { session, response } = play(12)
    expect(scheduled(accept(session, response), CARD_ID)).toEqual([[13, { wood: 1 }], [14, { food: 1 }]])
  })

  it('negative: two occupations do not meet the prerequisite', () => {
    const { response } = play(3, OCCUPATIONS.slice(0, 2))
    expect(response.state.players[0]!.minorHand).toContain(CARD_ID)
    expect(scheduled(response, CARD_ID)).toEqual([])
  })
})
