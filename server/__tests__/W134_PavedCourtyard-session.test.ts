import { afterEach, describe, expect, it } from 'vitest'
import type { GameState, PlayerState } from '../../shared/contract/types'

import { bonusScore } from './_helpers/card-play-lifecycle'
import { irrigationVariants } from './_helpers/irrigation-fixtures'
import { revealRoundSpaces } from './_helpers/session-fixtures'
import {
  disposeIrrigationSessions, expectSameAfterUndoAndRestore, farmer, irrigationGame, tree,
} from './_helpers/irrigation-card-session'
import { ok } from './_helpers/single-card-session'

const CARD_ID = 'W134_PavedCourtyard'
afterEach(disposeIrrigationSessions)

describe.each(irrigationVariants)('W134 Paved Courtyard: %s', (_name, options) => {
  const house = (trees: number, configure: (state: GameState, player: PlayerState) => void = () => {}) => irrigationGame((state, player) => {
    state.round = 6
    revealRoundSpaces(state, 'house-redevelopment')
    player.minorPlayed = [CARD_ID]
    player.fruitTrees = [tree(0, 4), tree(1, 4), tree(2, 4), tree(0, 3), tree(1, 3), tree(2, 3)].slice(0, trees)
    Object.assign(player.resources, { clay: 2, reed: 1 })
    configure(state, player)
  }, options)

  it.each([[1, 1], [2, 1], [3, 2], [4, 2], [5, 3], [6, 3]])('positive: a renovation with %i tree(s) gives %i point(s)', (trees, points) => {
    const session = house(trees)
    expectSameAfterUndoAndRestore(session, () => session.takeAction(0, 'house-redevelopment'), (entry, response) => {
      expect(farmer(entry).houseType).toBe('clay')
      expect(bonusScore(response, CARD_ID)).toBe(points)
    })
  })

  it('negative: nothing without a tree, without a renovation or for another player', () => {
    expect(bonusScore(ok(house(0).takeAction(0, 'house-redevelopment')), CARD_ID)).toBe(0)
    expect(bonusScore(ok(house(3).takeAction(0, 'day-laborer')), CARD_ID)).toBe(0)
    const other = house(3, state => {
      state.currentPlayerIndex = 1
      Object.assign(state.players[1]!.resources, { clay: 2, reed: 1 })
    })
    expect(bonusScore(ok(other.takeAction(1, 'house-redevelopment')), CARD_ID)).toBe(0)
    expect(farmer(other, 1).houseType).toBe('clay')
  })
})
