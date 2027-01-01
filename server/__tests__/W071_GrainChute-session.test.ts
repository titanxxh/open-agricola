import { afterEach, describe, expect, it } from 'vitest'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { bonusScore } from './_helpers/card-play-lifecycle'
import { irrigationVariants, ownMill } from './_helpers/irrigation-fixtures'
import { at, disposeIrrigationSessions, irrigationGame } from './_helpers/irrigation-card-session'
import { field, ok } from './_helpers/single-card-session'

const CARD_ID = 'W071_GrainChute'
afterEach(disposeIrrigationSessions)

describe.each(irrigationVariants)('W071 Grain Chute: %s', (_name, options) => {
  const game = (configure: (state: GameState, player: PlayerState) => void) => irrigationGame((state, player) => {
    player.minorPlayed = [CARD_ID]
    configure(state, player)
  }, options)
  const score = (configure: (state: GameState, player: PlayerState) => void) => bonusScore(game(configure).getState(), CARD_ID)

  it('positive: scores 1 point for each field tile beside a mill, planted or not', () => {
    expect(score((state, player) => {
      ownMill(state, 0, 'Pug', 'clay-pit')
      player.fields = [field(1, 4, 'grain', 3), field(0, 3), field(1, 3)]
    })).toBe(2)
  })

  it('positive: counts a field between two mills once', () => {
    expect(score((state, player) => {
      ownMill(state, 0, 'Pug', 'clay-pit')
      ownMill(state, 0, 'Fiber', 'reed-bank', { tile: at(2, 4) })
      player.fields = [field(1, 4)]
    })).toBe(1)
  })

  it('positive: follows the fields plowed during the game', () => {
    const session = game(state => ownMill(state, 0, 'Pug', 'clay-pit'))
    expect(bonusScore(session.getState(), CARD_ID)).toBe(0)
    ok(session.takeAction(0, 'farmland'))
    expect(bonusScore(ok(session.commitSelectionChoice(0, { tile: at(0, 3) })), CARD_ID)).toBe(1)
  })

  it('negative: fields without a mill beside them, card fields and the mill of another player score nothing', () => {
    expect(score((_state, player) => { player.fields = [field(0, 3), field(0, 4)] })).toBe(0)
    expect(score((state, player) => {
      ownMill(state, 0, 'Pug', 'clay-pit')
      player.minorPlayed.push('W034_Floodplain')
      player.fields = [field(2, 4)]
    })).toBe(0)
    expect(score((state, player) => {
      ownMill(state, 1, 'Pug', 'clay-pit')
      player.fields = [field(0, 3)]
    })).toBe(0)
  })
})
