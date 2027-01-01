import { afterEach, describe, expect, it } from 'vitest'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { bonusScore } from './_helpers/card-play-lifecycle'
import { irrigationVariants, ownMill } from './_helpers/irrigation-fixtures'
import { at, buildCanals, disposeIrrigationSessions, irrigationGame } from './_helpers/irrigation-card-session'

const CARD_ID = 'W056_MarketTollRights'
const MILLS = [['Pug', 'clay-pit'], ['Fiber', 'reed-bank'], ['Wood', 'forest'], ['Common', 'day-laborer']] as const
const TILES = [at(0, 4), at(1, 4), at(2, 4), at(0, 3)]
const ALL_CANALS = ['H-0-4', 'V-0-4', 'H-1-4', 'V-1-4', 'H-2-4', 'V-2-4', 'H-3-4', 'V-0-3', 'H-0-3', 'H-1-3']
afterEach(disposeIrrigationSessions)

describe.each(irrigationVariants)('W056 Market Toll Rights: %s', (_name, options) => {
  const game = (count: number, canals: string[], configure: (state: GameState, player: PlayerState) => void = () => {}) =>
    irrigationGame((state, player) => {
      player.minorPlayed = [CARD_ID]
      for (const [index, [name, spaceId]] of MILLS.slice(0, count).entries()) ownMill(state, 0, name, spaceId, { tile: TILES[index]! })
      player.canals = canals
      configure(state, player)
    }, options)

  it.each([[1, 1], [2, 3], [3, 5], [4, 5]])('positive: %i mills with water on 4 sides score %i', (count, score) => {
    expect(bonusScore(game(count, ALL_CANALS).getState(), CARD_ID)).toBe(score)
  })

  it('positive: counts a mill from its fourth canal on', () => {
    const session = game(1, ALL_CANALS.slice(0, 2), (_state, player) => { player.resources.wood = 1 })
    expect(bonusScore(session.getState(), CARD_ID)).toBe(0)
    expect(bonusScore(buildCanals(session, ['H-1-4']), CARD_ID)).toBe(1)
  })

  it('negative: lower mills, the mills of another player and the card in the hand score nothing', () => {
    expect(bonusScore(game(2, ['H-1-4']).getState(), CARD_ID)).toBe(0)
    expect(bonusScore(game(0, [], state => ownMill(state, 1, 'Pug', 'clay-pit', { level: 4 })).getState(), CARD_ID)).toBe(0)
    expect(bonusScore(game(1, ALL_CANALS, (_state, player) => {
      player.minorPlayed = []
      player.minorHand = [CARD_ID]
    }).getState(), CARD_ID)).toBe(0)
  })
})
