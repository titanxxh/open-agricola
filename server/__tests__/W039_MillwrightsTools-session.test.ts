import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { answerHarvest, enterHarvestRound, irrigationVariants, mill, ownMill, space } from './_helpers/irrigation-fixtures'
import {
  at, disposeIrrigationSessions, expectReactions, expectTurnEnd, farmer, irrigationGame, manualOrderGame, react, restored,
} from './_helpers/irrigation-card-session'
import { accept, endRound, field, ok } from './_helpers/single-card-session'

const CARD_ID = 'W039_MillwrightsTools'
afterEach(disposeIrrigationSessions)

const onMill = (session: GameSession, seat: number, name: string) =>
  Object.fromEntries(Object.entries(farmer(session, seat).cardStates[mill(name)]?.counters ?? {}).filter(([, amount]) => amount > 0))

describe.each(irrigationVariants)('W039 Millwright\'s Tools: %s', (_name, options) => {
  const game = (configure: (state: GameState, player: PlayerState) => void) => irrigationGame((state, player) => {
    player.minorPlayed = [CARD_ID]
    configure(state, player)
  }, options)

  it.each([[1, { food: 1 }], [3, { food: 2, cider: 1 }], [4, { food: 3, cider: 1 }]])(
    'positive: puts the bonus of level %i on the mill when its owner uses the space', (level, bonus) => {
      const session = game(state => ownMill(state, 0, 'Cider', 'fruit-seeds', { level }))
      expectTurnEnd(session.takeAction(0, 'fruit-seeds'))
      expect(onMill(session, 0, 'Cider')).toEqual(bonus)
      expect(farmer(session).resources).toMatchObject({ food: 20, fruit: 1, cider: 2 })
      ok(session.undoAction())
      expect(onMill(session, 0, 'Cider')).toEqual({})
    })

  it('positive: counts the canals that this use of the space built beside the mill', () => {
    const session = game((state, player) => {
      player.resources.wood = 2
      ownMill(state, 0, 'Drainage', 'irrigation', { level: 2 })
    })
    ok(session.takeAction(0, 'irrigation'))
    const reward = ok(session.commitSelectionChoice(0, { edges: ['V-0-4', 'H-0-4'] }))
    const copy = restored(session)
    for (const entry of [copy, session]) {
      expectTurnEnd(accept(entry, entry === session ? reward : entry.getState()))
      expect(onMill(entry, 0, 'Drainage')).toEqual({ food: 3, canal: 1 })
    }
  })

  it('positive: the harvest brings these goods in as usual', () => {
    const session = game((state, player) => {
      state.round = 4
      player.resources.food = 0
      ownMill(state, 0, 'Pug', 'clay-pit', { level: 3 })
      space(state, 'clay-pit').resources.clay = 2
    })
    expectTurnEnd(session.takeAction(0, 'clay-pit'))
    expect(farmer(session).resources).toMatchObject({ clay: 2, food: 0 })
    enterHarvestRound(session.state)
    session.loadState(session.state)
    answerHarvest(session)
    expect(farmer(session).resources.clay).toBe(3)
    expect(onMill(session, 0, 'Pug')).toEqual({})
  })

  it('shares its window with C121_ClayKneader', () => {
    const session = manualOrderGame((state, player) => {
      player.minorPlayed = [CARD_ID]
      player.occupationPlayed = ['C121_ClayKneader']
      ownMill(state, 0, 'Grain', 'grain-seeds')
    }, options)
    const offered = ok(session.takeAction(0, 'grain-seeds'))
    expectReactions(offered, [CARD_ID, 'C121_ClayKneader'])
    expectTurnEnd(react(session, offered, CARD_ID))
    expect(onMill(session, 0, 'Grain')).toEqual({ food: 1 })
    expect(farmer(session).resources.clay).toBe(1)
  })

  it('positive: also when D018_SteamPlow uses the space without a person', () => {
    const session = game((state, player) => {
      player.minorPlayed = [CARD_ID, 'D018_SteamPlow']
      Object.assign(player.resources, { wood: 2, food: 10 })
      player.fields = [field(0, 3)]
      ownMill(state, 0, 'Furrow', 'farmland')
    })
    endRound(session, (interaction, entry) => {
      if (interaction.request.kind === 'farm-select') return entry.commitSelectionChoice(0, { tile: at(0, 2) })
      return entry.resolveChoice(interaction.playerIndex, interaction.request.options![0]!.value)
    })
    expect(farmer(session).fields).toHaveLength(2)
    expect(onMill(session, 0, 'Furrow')).toEqual({ food: 1 })
  })

  it('negative: nothing on a loaded mill, on another player\'s mill, on an uncovered space or without the card', () => {
    const loaded = game(state => ownMill(state, 0, 'Cider', 'fruit-seeds', { level: 4, goods: { food: 1 } }))
    expectTurnEnd(loaded.takeAction(0, 'fruit-seeds'))
    expect(onMill(loaded, 0, 'Cider')).toEqual({ food: 1 })

    const visitor = game(state => ownMill(state, 1, 'Cider', 'fruit-seeds'))
    expectTurnEnd(visitor.takeAction(0, 'fruit-seeds'))
    expect(onMill(visitor, 1, 'Cider')).toEqual({ food: 1 })
    expect(farmer(visitor).cardStates[CARD_ID]).toBeUndefined()

    const uncovered = game(state => ownMill(state, 0, 'Cider', 'fruit-seeds'))
    expectTurnEnd(uncovered.takeAction(0, 'grain-seeds'))
    expect(onMill(uncovered, 0, 'Cider')).toEqual({})

    const inHand = irrigationGame((state, player) => {
      player.minorHand = [CARD_ID]
      state.players[1]!.minorPlayed = [CARD_ID]
      ownMill(state, 0, 'Cider', 'fruit-seeds')
    }, options)
    expectTurnEnd(inHand.takeAction(0, 'fruit-seeds'))
    expect(onMill(inHand, 0, 'Cider')).toEqual({})
  })
})
