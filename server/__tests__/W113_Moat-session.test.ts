import { afterEach, describe, expect, it } from 'vitest'
import type { PlayerState } from '../../shared/contract/types'
import { bonusScore } from './_helpers/card-play-lifecycle'
import { irrigationVariants } from './_helpers/irrigation-fixtures'
import { at, buildCanals, disposeIrrigationSessions, irrigationGame } from './_helpers/irrigation-card-session'

const CARD_ID = 'W113_Moat'
afterEach(disposeIrrigationSessions)

describe.each(irrigationVariants)('W113 Moat: %s', (_name, options) => {
  const score = (configure: (player: PlayerState) => void, cardIds = [CARD_ID]) => {
    const session = irrigationGame((_state, player) => {
      player.minorPlayed = [CARD_ID]
      player.houseType = 'stone'
      player.rooms = 3
      player.roomTiles = [at(0, 0), at(1, 0), at(2, 0)]
      configure(player)
    }, options)
    return cardIds.map(cardId => bonusScore(session.getState(), cardId))
  }

  it('positive: scores 1 point for each stone room beside a canal token, once for each room', () => {
    expect(score(player => { player.canals = ['V-0-1'] })).toEqual([1])
    expect(score(player => { player.canals = ['H-0-0', 'V-0-1', 'V-1-1', 'H-3-0'] })).toEqual([3])
  })

  it('positive: follows the canals during the game', () => {
    const session = irrigationGame((_state, player) => {
      player.minorPlayed = [CARD_ID]
      player.houseType = 'stone'
      player.roomTiles = [at(0, 3), at(0, 2)]
      player.resources.wood = 2
    }, options)
    expect(bonusScore(session.getState(), CARD_ID)).toBe(0)
    expect(bonusScore(buildCanals(session, ['H-1-4', 'V-0-4']), CARD_ID)).toBe(1)
  })

  it('positive: only one card scores for the stone house, the one that gives more', () => {
    const both = (cardId: string, canals: string[]) => score(player => {
      player.minorPlayed = [CARD_ID, cardId]
      player.canals = canals
    }, [CARD_ID, cardId])
    expect(both('C030_HalfTimberedHouse', ['V-0-1'])).toEqual([0, 3])
    expect(both('D034_LuxuriousHostel', ['V-0-1'])).toEqual([0, 4])
    expect(score(player => {
      player.minorPlayed = [CARD_ID, 'D034_LuxuriousHostel']
      player.rooms = 2
      player.roomTiles = [at(1, 0), at(2, 0)]
      player.canals = ['V-1-1', 'V-2-1']
    }, [CARD_ID, 'D034_LuxuriousHostel'])).toEqual([2, 0])
  })

  it('negative: the river, a clay house, canals elsewhere and the card in the hand score nothing', () => {
    expect(score(player => { player.roomTiles = [at(0, 4), at(1, 4), at(2, 4)] })).toEqual([0])
    expect(score(player => { player.houseType = 'clay'; player.canals = ['V-0-1'] })).toEqual([0])
    expect(score(player => { player.canals = ['H-1-4', 'V-0-2'] })).toEqual([0])
    expect(score(player => { player.minorPlayed = []; player.minorHand = [CARD_ID]; player.canals = ['V-0-1'] })).toEqual([0])
  })
})
