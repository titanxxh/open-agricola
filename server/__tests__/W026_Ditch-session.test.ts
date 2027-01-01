import { afterEach, describe, expect, it } from 'vitest'
import { answerHarvest, enterHarvestRound, irrigationVariants, ownMill, playFromHand } from './_helpers/irrigation-fixtures'
import {
  buildCanals, changedGoods, disposeIrrigationSessions, expectOffer, expectReactions, expectSameAfterUndoAndRestore, expectTurnEnd, farmer,
  irrigationGame, manualOrderGame, react,
} from './_helpers/irrigation-card-session'
import { accept, ok, skip, waiting } from './_helpers/single-card-session'

const CARD_ID = 'W026_Ditch'
afterEach(disposeIrrigationSessions)

describe.each(irrigationVariants)('W026 Ditch: %s', (_name, options) => {
  const game = (food = 1) => irrigationGame((_state, player) => {
    player.minorPlayed = [CARD_ID]
    Object.assign(player.resources, { wood: 3, food })
  }, options)

  it('positive: builds 1 more canal for 1 food after each time, but not after its own', () => {
    const session = game(2)
    const gained = changedGoods(session)
    const offered = buildCanals(session, ['H-1-4', 'H-1-3'])
    expectOffer(offered, CARD_ID)
    const { request } = waiting(accept(session, offered))
    expect(request).toMatchObject({ kind: 'farm-select', farm: { farmType: 'canal', maxSelections: 1 } })
    expect(session.commitSelectionChoice(0, { edges: ['H-1-2', 'H-1-1'] }).ok).toBe(false)
    expectTurnEnd(session.commitSelectionChoice(0, { edges: ['H-1-2'] }))
    expect(farmer(session).canals).toEqual(['H-1-4', 'H-1-3', 'H-1-2'])
    expect(gained()).toEqual({ wood: -2, food: -1, clay: 1 })
  })

  it('positive: also after the free canal of a mill in the harvest', () => {
    const session = irrigationGame((state, player) => {
      enterHarvestRound(state)
      player.minorPlayed = [CARD_ID]
      ownMill(state, 0, 'Brine', 'fishing', { goods: { food: 2, canal: 1 } })
    }, options)
    ok(session.performRoundEnd())
    const offered = ok(session.commitSelectionChoice(0, { edges: ['H-1-4'] }))
    expectOffer(offered, CARD_ID)
    accept(session, offered)
    answerHarvest(session, session.commitSelectionChoice(0, { edges: ['H-1-3'] }))
    expect(farmer(session).canals).toEqual(['H-1-4', 'H-1-3'])
  })

  it('comes back after undo and continues in a restored session', () => {
    const session = game()
    expectSameAfterUndoAndRestore(session, () => buildCanals(session, ['H-1-4']), (entry, offered) => {
      accept(entry, offered)
      expectTurnEnd(entry.commitSelectionChoice(0, { edges: ['H-1-3'] }))
      expect(farmer(entry)).toMatchObject({ canals: ['H-1-4', 'H-1-3'], resources: { food: 0, wood: 2, clay: 1 } })
    })
  })

  it('shares its window with W059_WaterWheel, in the order the player chooses', () => {
    const start = () => {
      const session = manualOrderGame((state, player) => {
        player.minorPlayed = [CARD_ID, 'W059_WaterWheel']
        player.resources.wood = 3
        ownMill(state, 0, 'Cider', 'fruit-seeds', { level: 3 })
      }, options)
      const offered = buildCanals(session, ['H-0-4'])
      expectReactions(offered, [CARD_ID, 'W059_WaterWheel'])
      return { session, offered }
    }
    const wheelFirst = start()
    const wheel = accept(wheelFirst.session, react(wheelFirst.session, wheelFirst.offered, 'W059_WaterWheel'))
    expect(farmer(wheelFirst.session).resources).toMatchObject({ fruit: 1, cider: 2 })
    expectReactions(wheel, [CARD_ID])

    const ditchFirst = start()
    accept(ditchFirst.session, react(ditchFirst.session, ditchFirst.offered, CARD_ID))
    const back = ok(ditchFirst.session.commitSelectionChoice(0, { edges: ['H-0-3'] }))
    expect(farmer(ditchFirst.session).canals).toHaveLength(4)
    expectReactions(back, ['W059_WaterWheel'])
  })

  it('negative: nothing without food, when declined, in the hand or for another player', () => {
    const poor = game(0)
    expectTurnEnd(buildCanals(poor, ['H-1-4']))

    const declined = game()
    expectTurnEnd(skip(declined, buildCanals(declined, ['H-1-4'])))
    expect(farmer(declined)).toMatchObject({ canals: ['H-1-4'], resources: { food: 1 } })

    const inHand = irrigationGame((state, player) => {
      player.minorHand = [CARD_ID]
      state.players[1]!.minorPlayed = [CARD_ID]
      player.resources.wood = 1
    }, options)
    expectTurnEnd(buildCanals(inHand, ['H-1-4']))
  })

  it('needs 1 minor improvement to be played', () => {
    const shop = (minorPlayed: string[], improvements: string[] = []) => irrigationGame((_state, player) => {
      Object.assign(player, { minorHand: [CARD_ID, '__test_placeholder__'], minorPlayed, improvements })
      player.resources.clay = 2
    }, options)
    expect(playFromHand(shop(['W021_DredgingRights']), CARD_ID).state.players[0]).toMatchObject({
      minorPlayed: ['W021_DredgingRights', CARD_ID], resources: { clay: 0 },
    })
    expect(JSON.stringify(shop([], ['Major_Well']).takeAction(0, 'meeting-place').interaction)).not.toContain(CARD_ID)
  })
})
