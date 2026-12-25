import { afterEach, describe, expect, it } from 'vitest'
import { playOccupation } from './_helpers/card-play-lifecycle'
import { cardSession, disposeCardSessions, offers, offersCard, ok, scheduled } from './_helpers/single-card-session'

const CARD_ID = 'G138_EmployeeOfTheMonth'
afterEach(disposeCardSessions)

describe('G138 Employee of the Month', () => {
  const play = (occupations: string[], round = 3) => {
    const session = cardSession({ players: 3, round }, player => {
      player.occupationHand = [CARD_ID]
      player.occupationPlayed = occupations
      player.resources.food = 1
    })
    return { session, response: playOccupation(session, CARD_ID) }
  }
  const THREE = ['F106_Architect', 'F099_Glutton', 'F104_Oceanographer']

  it('positive: three earlier occupations place three different goods', () => {
    const { session } = play(THREE)
    ok(session.resolveChoice(0, 'wood'))
    const second = ok(session.resolveChoice(0, 'sheep'))
    expect(offers(second).map(entry => entry.value)).not.toContain('wood')
    const response = ok(session.resolveChoice(0, 'stone'))
    expect(scheduled(response, CARD_ID)).toEqual([[4, { wood: 1 }], [5, { sheep: 1 }], [6, { stone: 1 }]])
  })

  it('positive: stops at the last round space', () => {
    const { session } = play(THREE, 13)
    expect(scheduled(ok(session.resolveChoice(0, 'cattle')), CARD_ID)).toEqual([[14, { cattle: 1 }]])
  })

  it('negative: a good cannot be placed twice', () => {
    const { session } = play(THREE.slice(0, 2))
    ok(session.resolveChoice(0, 'wood'))
    expect(session.resolveChoice(0, 'wood').ok).toBe(false)
  })

  it('negative: as the first occupation it places nothing', () => {
    const { response } = play([])
    expect(response.state.players[0]!.occupationPlayed).toContain(CARD_ID)
    expect(scheduled(response, CARD_ID)).toEqual([])
    expect(offersCard(response, CARD_ID)).toBe(false)
  })
})
