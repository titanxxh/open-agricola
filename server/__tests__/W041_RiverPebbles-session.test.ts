import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession } from '../game/authoritative-session'
import { irrigationVariants, playFromHand } from './_helpers/irrigation-fixtures'
import {
  buildCanals, disposeIrrigationSessions, expectReactions, expectSameAfterUndoAndRestore, expectTurnEnd, farmer, irrigationGame,
  manualOrderGame, react, restored,
} from './_helpers/irrigation-card-session'
import { endRound, scheduled } from './_helpers/single-card-session'

const CARD_ID = 'W041_RiverPebbles'
afterEach(disposeIrrigationSessions)

describe.each(irrigationVariants)('W041 River Pebbles: %s', (_name, options) => {
  const game = (round = 1, zone: 'minorPlayed' | 'minorHand' = 'minorPlayed') => irrigationGame((state, player) => {
    state.round = round
    player[zone] = [CARD_ID]
    player.resources.wood = 6
  }, options)
  const stones = (session: GameSession) => scheduled(session.getState(), CARD_ID)

  it('positive: places 1 stone 3 rounds later for each time, however many canals', () => {
    const session = game(5)
    expectTurnEnd(buildCanals(session, ['H-1-4', 'H-1-3', 'H-1-2']))
    expect(stones(session)).toEqual([[8, { stone: 1 }]])
    expect(farmer(session).resources.stone).toBe(0)
  })

  it('positive: gives the stone at the start of that round, also in a restored session', () => {
    const session = game()
    buildCanals(session, ['H-1-4'])
    for (const entry of [restored(session), session]) {
      endRound(entry)
      endRound(entry)
      expect(entry.state.round).toBe(3)
      expect(farmer(entry).resources.stone).toBe(0)
      endRound(entry)
      expect(entry.state.round).toBe(4)
      expect(farmer(entry).resources.stone).toBe(1)
      expect(stones(entry)).toEqual([])
    }
  })

  it('counts each building again, and takes the stone back on undo', () => {
    const session = irrigationGame((_state, player) => {
      player.minorPlayed = [CARD_ID, 'W026_Ditch']
      player.resources.wood = 1
    }, options)
    expectSameAfterUndoAndRestore(session, () => buildCanals(session, ['H-1-4']), (entry, offered) => {
      expect(stones(entry)).toEqual([])
      if (offered.interaction.stateId !== 'wait') throw new Error('expected the offer of W026_Ditch')
      entry.resolveChoice(0, offered.interaction.request.options![0]!.value)
      expectTurnEnd(entry.commitSelectionChoice(0, { edges: ['H-1-3'] }))
      expect(stones(entry)).toEqual([[4, { stone: 1 }], [4, { stone: 1 }]])
    })
    expect(stones(session)).toEqual([])
  })

  it('shares its window with W082_DrainageGrate', () => {
    const session = manualOrderGame((_state, player) => {
      player.minorPlayed = [CARD_ID, 'W082_DrainageGrate']
      player.resources.wood = 2
    }, options)
    const offered = buildCanals(session, ['H-1-4', 'H-1-3'])
    expectReactions(offered, [CARD_ID, 'W082_DrainageGrate'])
    expectTurnEnd(react(session, offered, CARD_ID))
    expect(stones(session)).toEqual([[4, { stone: 1 }]])
    expect(farmer(session).resources.grain).toBe(1)
  })

  it('negative: nothing after round 11, in the hand or for a canal of another player', () => {
    const late = game(12)
    buildCanals(late, ['H-1-4'])
    expect(stones(late)).toEqual([])
    expect(farmer(late).cardStates[CARD_ID]).toBeUndefined()
    const last = game(11)
    buildCanals(last, ['H-1-4'])
    expect(stones(last)).toEqual([[14, { stone: 1 }]])

    const inHand = game(1, 'minorHand')
    buildCanals(inHand, ['H-1-4'])
    expect(stones(inHand)).toEqual([])

    const other = irrigationGame((state, player) => {
      player.minorPlayed = [CARD_ID]
      state.currentPlayerIndex = 1
      state.players[1]!.resources.wood = 1
    }, options)
    buildCanals(other, ['H-1-4'], 1)
    expect(stones(other)).toEqual([])
  })

  it('needs 2 canal tokens to be played; the river does not count', () => {
    const shop = (canals: string[]) => irrigationGame((_state, player) => {
      player.minorHand = [CARD_ID, '__test_placeholder__']
      player.canals = canals
    }, options)
    expect(playFromHand(shop(['H-1-4', 'H-1-3']), CARD_ID).state.players[0]!.minorPlayed).toEqual([CARD_ID])
    expect(JSON.stringify(shop(['H-1-4']).takeAction(0, 'meeting-place').interaction)).not.toContain(CARD_ID)
  })
})
