import { afterEach, describe, expect, it } from 'vitest'
import type { PlayerState } from '../../shared/contract/types'
import { bonusScore } from './_helpers/card-play-lifecycle'
import { canalsForLevel, irrigationVariants, ownMill } from './_helpers/irrigation-fixtures'
import { at, disposeIrrigationSessions, irrigationGame, tree } from './_helpers/irrigation-card-session'
import { field } from './_helpers/single-card-session'

const CARD_ID = 'W073_DuckPool'
const TWO_POOLS = [...canalsForLevel(4), 'V-1-4', 'H-2-4']
afterEach(disposeIrrigationSessions)

describe.each(irrigationVariants)('W073 Duck Pool: %s', (_name, options) => {
  const game = (canals: string[], configure: (player: PlayerState) => void = () => {}) => irrigationGame((_state, player) => {
    player.minorPlayed = [CARD_ID]
    player.canals = canals
    configure(player)
  }, options)
  const score = (...setup: Parameters<typeof game>) => bonusScore(game(...setup).getState(), CARD_ID)

  it('positive: scores 2 points for each unused space with water on 4 sides, and the space stays unused', () => {
    expect(score(canalsForLevel(4))).toBe(2)
    const response = game(TWO_POOLS).getState()
    expect(bonusScore(response, CARD_ID)).toBe(4)
    expect(response.scores[0]!.categories.find(({ key }) => key === 'empty')).toMatchObject({ quantity: 13, total: -13 })
  })

  it('negative: used spaces, 3 canals, and the card in the hand score nothing', () => {
    for (const use of [
      (player: PlayerState) => { player.fields = [field(0, 4)] },
      (player: PlayerState) => { player.fruitTrees = [tree(0, 4)] },
      (player: PlayerState) => { player.stableTiles = [at(0, 4)] },
      (player: PlayerState) => { player.roomTiles = [at(0, 4), at(1, 4)] },
      (player: PlayerState) => { player.minorPlayed = []; player.minorHand = [CARD_ID] },
    ]) expect(score(canalsForLevel(4), use)).toBe(0)
    expect(score(canalsForLevel(3))).toBe(0)
    const withMill = irrigationGame((state, player) => {
      player.minorPlayed = [CARD_ID]
      ownMill(state, 0, 'Pug', 'clay-pit', { level: 4 })
    }, options)
    expect(bonusScore(withMill.getState(), CARD_ID)).toBe(0)
  })
})
