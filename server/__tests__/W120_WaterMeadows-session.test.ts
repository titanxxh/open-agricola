import { afterEach, describe, expect, it } from 'vitest'
import type { PlayerState } from '../../shared/contract/types'
import { bonusScore } from './_helpers/card-play-lifecycle'
import { irrigationVariants, playFromHand } from './_helpers/irrigation-fixtures'
import { canPlayFromHand, disposeIrrigationSessions, irrigationGame } from './_helpers/irrigation-card-session'
import { field } from './_helpers/single-card-session'

const CARD_ID = 'W120_WaterMeadows'
const FIELDS = [field(0, 4, 'grain', 3), field(1, 4), field(2, 4), field(0, 3)]
const CANALS = ['V-0-4', 'H-1-4', 'V-1-4', 'H-2-4', 'V-2-4', 'V-0-3', 'H-1-3']
afterEach(disposeIrrigationSessions)

describe.each(irrigationVariants)('W120 Water Meadows: %s', (_name, options) => {
  const score = (canals: string[], configure: (player: PlayerState) => void = () => {}) =>
    bonusScore(irrigationGame((_state, player) => {
      player.minorPlayed = [CARD_ID]
      player.fields = FIELDS
      player.canals = canals
      configure(player)
    }, options).getState(), CARD_ID)

  it('positive: scores 1 point for each field tile with 3 or 4 canals, at most 3', () => {
    expect(score(CANALS.slice(0, 2))).toBe(1)
    expect(score(CANALS.slice(0, 4))).toBe(2)
    expect(score(CANALS)).toBe(3)
  })

  it('negative: fields with less water, other spaces and card fields score nothing', () => {
    expect(score(['H-1-4'])).toBe(0)
    expect(score(CANALS, player => { player.fields = [] })).toBe(0)
    expect(score([], player => { player.minorPlayed.push('W034_Floodplain') })).toBe(0)
  })

  it('needs 2 field tiles to be played', () => {
    const shop = (count: number) => irrigationGame((_state, player) => {
      player.minorHand = [CARD_ID, '__test_placeholder__']
      player.minorPlayed = ['W034_Floodplain']
      player.fields = FIELDS.slice(0, count)
    }, options)
    expect(playFromHand(shop(2), CARD_ID).state.players[0]!.minorPlayed).toContain(CARD_ID)
    expect(canPlayFromHand(shop(1), CARD_ID)).toBe(false)
  })
})
