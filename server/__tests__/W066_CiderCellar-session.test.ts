import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession } from '../game/authoritative-session'
import { bonusScore } from './_helpers/card-play-lifecycle'
import { createIrrigationGame, irrigationVariants } from './_helpers/irrigation-fixtures'

const CARD_ID = 'W066_CiderCellar'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

describe.each(irrigationVariants)('W066 Cider Cellar: %s', (_name, options) => {
  const score = (cider: number, zone: 'minorPlayed' | 'minorHand' = 'minorPlayed') => {
    const session = createIrrigationGame((state, player) => {
      player[zone] = [CARD_ID]
      player.resources.cider = cider
      state.players[1]!.resources.cider = 3
    }, options)
    sessions.push(session)
    const response = session.getState()
    expect(bonusScore(response, CARD_ID, 1)).toBe(0)
    return bonusScore(response, CARD_ID)
  }

  it.each([[1, 1], [4, 4], [6, 4]])('positive: %i cider in the supply score %i points', (cider, points) => {
    expect(score(cider)).toBe(points)
  })

  it('negative: an empty supply or the card in the hand scores nothing', () => {
    expect(score(0)).toBe(0)
    expect(score(3, 'minorHand')).toBe(0)
  })
})
