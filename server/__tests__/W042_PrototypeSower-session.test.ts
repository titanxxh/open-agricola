import { afterEach, describe, expect, it } from 'vitest'
import type { GameState, PlayerState } from '../../shared/contract/types'

import { irrigationVariants } from './_helpers/irrigation-fixtures'
import { revealRoundSpaces } from './_helpers/session-fixtures'
import {
  canPlayFromHand, disposeIrrigationSessions, expectSameAfterUndoAndRestore, expectTurnEnd, farmer, irrigationGame,
} from './_helpers/irrigation-card-session'
import { accept, endRound, field, ok, scheduled } from './_helpers/single-card-session'

type Sowing = { row: number; col: number; crop: 'grain' | 'vegetable' }

const CARD_ID = 'W042_PrototypeSower'
afterEach(disposeIrrigationSessions)

describe.each(irrigationVariants)('W042 Prototype Sower: %s', (_name, options) => {
  const farm = (configure: (state: GameState, player: PlayerState) => void = () => {}) => irrigationGame((state, player) => {
    state.round = 2
    revealRoundSpaces(state, 'grain-utilization')
    player.minorPlayed = [CARD_ID]
    player.fields = [field(0, 4), field(1, 4)]
    Object.assign(player.resources, { grain: 2, vegetable: 2 })
    configure(state, player)
  }, options)
  const sow = (session: ReturnType<typeof farm>, ...crops: Sowing[]) => {
    ok(session.takeAction(0, 'grain-utilization'))
    return ok(session.commitSelectionChoice(0, { crops }))
  }
  const vegetable: Sowing = { row: 0, col: 4, crop: 'vegetable' }

  it('positive: places 1 fruit on the next round space, however many vegetables are planted', () => {
    const session = farm()
    expectSameAfterUndoAndRestore(session, () => sow(session, vegetable, { ...vegetable, row: 1 }), (_entry, end) => {
      expectTurnEnd(end)
      expect(scheduled(end, CARD_ID)).toMatchObject([[3, { fruit: 1 }]])
    })
    sow(session, vegetable)
    endRound(session)
    expect(session.state.round).toBe(3)
    expect(farmer(session).resources.fruit).toBe(1)
  })

  it('negative: nothing for grain, in the last round or for another player', () => {
    expect(scheduled(sow(farm(), { ...vegetable, crop: 'grain' }), CARD_ID)).toEqual([])
    expect(scheduled(sow(farm(state => { state.round = 14 }), vegetable), CARD_ID)).toEqual([])
    const other = farm(state => {
      state.currentPlayerIndex = 1
      state.players[1]!.fields = [field(0, 4)]
      state.players[1]!.resources.vegetable = 1
    })
    ok(other.takeAction(1, 'grain-utilization'))
    expect(scheduled(ok(other.commitSelectionChoice(1, { crops: [vegetable] })), CARD_ID)).toEqual([])
  })

  it('negative: nothing for a conditional sow', () => {
    const session = farm((state, player) => {
      revealRoundSpaces(state, 'fruit-utilization')
      player.minorPlayed = [CARD_ID, 'W105_RiverTerraces']
      player.fields = []
      player.canals = ['H-1-4', 'V-0-4']
      player.resources.grain = 0
    })
    ok(session.takeAction(0, 'farmland'))
    const end = accept(session, ok(session.commitSelectionChoice(0, { tile: { row: 0, col: 4 } })))
    expect(farmer(session).fields).toMatchObject([{ stacks: [{ kind: 'vegetable' }] }])
    expect(scheduled(end, CARD_ID)).toEqual([])
  })

  it('needs 2 occupations to be played', () => {
    const shop = (occupations: string[]) => irrigationGame((_state, player) => {
      player.minorHand = [CARD_ID, '__test_placeholder__']
      player.occupationPlayed = occupations
      player.resources.wood = 1
    }, options)
    expect(canPlayFromHand(shop(['A114_Conjurer', 'A115_ChiefForester']), CARD_ID)).toBe(true)
    expect(canPlayFromHand(shop(['A114_Conjurer']), CARD_ID)).toBe(false)
  })
})
