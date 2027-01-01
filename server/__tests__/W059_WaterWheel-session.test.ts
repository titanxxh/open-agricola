import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { GameState, PlayerState, Resource } from '../../shared/contract/types'
import { addWorkerRef } from '../../shared/domain/space'
import { answerHarvest, enterHarvestRound, irrigationVariants, mill, ownMill, space } from './_helpers/irrigation-fixtures'
import {
  at, buildCanals, changedGoods, disposeIrrigationSessions, expectOffer, expectReactions, expectSameAfterUndoAndRestore, expectTurnEnd,
  farmer, irrigationGame, manualOrderGame, pickTiles, react,
} from './_helpers/irrigation-card-session'
import { accept, field, ok, skip, waiting } from './_helpers/single-card-session'

const CARD_ID = 'W059_WaterWheel'
const FOURTH = 'H-0-4'
afterEach(disposeIrrigationSessions)

describe.each(irrigationVariants)('W059 Water Wheel: %s', (_name, options) => {
  const wheel = (name: string, spaceId: string, configure: (state: GameState, player: PlayerState) => void = () => {}) =>
    irrigationGame((state, player) => {
      player.minorPlayed = [CARD_ID]
      Object.assign(player.resources, { wood: 1, food: 5 })
      ownMill(state, 0, name, spaceId, { level: 3 })
      configure(state, player)
    }, options)
  const completed = (session: GameSession): SessionResponse => {
    const offered = buildCanals(session, [FOURTH])
    expectOffer(offered, CARD_ID)
    return offered
  }
  const usedSpaces = (session: GameSession) => session.state.events
    .flatMap(event => event.type === 'actionSpace.useStarted' ? [event.spaceId] : [])
  const choose = (session: GameSession, response: SessionResponse, actionId: string) => {
    const option = waiting(response).request.options?.find(({ labelKey, value }) => labelKey === `actions.${actionId}.name` || value === actionId)
    expect(option, actionId).toBeDefined()
    return ok(session.resolveChoice(0, option!.value))
  }

  it.each([
    ['Pug', 'clay-pit', { clay: 4 }, { clay: 5 }],
    ['Fiber', 'reed-bank', { wood: 2, reed: 2 }, { wood: 1, reed: 2, clay: 1 }],
    ['Common', 'day-laborer', { food: 4 }, { food: 4, clay: 1 }],
  ] as const)('positive: takes the goods that lie on the space of the %s Mill', (name, spaceId, stock, gained) => {
    const session = wheel(name, spaceId, state => Object.assign(space(state, spaceId).resources, stock))
    const change = changedGoods(session)
    expectTurnEnd(accept(session, completed(session)))
    expect(change()).toEqual({ ...{ wood: -1 }, ...gained })
    expect(Object.values(space(session.state, spaceId).resources).every(amount => amount === 0)).toBe(true)
  })

  it('positive: uses the changed action of the Cider, Guild and Wood Mill', () => {
    const cider = wheel('Cider', 'fruit-seeds')
    const drinks = changedGoods(cider)
    accept(cider, completed(cider))
    expect(drinks()).toEqual({ wood: -1, clay: 1, fruit: 1, cider: 1 })

    const guild = wheel('Guild', 'lessons', (_state, player) => {
      player.occupationPlayed = ['__a__', '__b__']
      player.occupationHand = ['A115_ChiefForester', '__test_placeholder__']
    })
    const lessons = changedGoods(guild)
    accept(guild, completed(guild))
    expect(farmer(guild).occupationPlayed).toContain('A115_ChiefForester')
    expect(lessons()).toEqual({ wood: -1, clay: 1, food: 1 })

    const wood = wheel('Wood', 'forest', state => { space(state, 'forest').resources.wood = 3 })
    const boar = changedGoods(wood)
    accept(wood, completed(wood))
    expect(boar()).toEqual({ wood: 2, clay: 1, boar: 1 })
  })

  it('positive: an empty Forest still gives the wild boar, and a ban on using a space does not stop its effects', () => {
    const forest = wheel('Wood', 'forest', state => { space(state, 'forest').resources.wood = 0 })
    expect(forest.getState().actionAvailability?.forest).toBe(false)
    const boar = changedGoods(forest)
    accept(forest, completed(forest))
    expect(boar()).toEqual({ wood: -1, clay: 1, boar: 1 })

    const graduate = wheel('Guild', 'lessons', (_state, player) => {
      player.occupationPlayed = ['F097_FarmSchoolGraduate']
      player.occupationHand = ['A115_ChiefForester', '__test_placeholder__']
    })
    expect(graduate.getState().actionAvailability?.lessons).toBe(false)
    accept(graduate, completed(graduate))
    expect(farmer(graduate).occupationPlayed).toEqual(['F097_FarmSchoolGraduate', 'A115_ChiefForester'])
  })

  it('positive: plays a minor improvement for 1 building resource less with the Council Mill', () => {
    const session = wheel('Council', 'meeting-place', (state, player) => {
      player.minorHand = ['A041_VegetableSlicer', '__test_placeholder__']
      state.players.forEach((entry, seat) => { entry.startPlayer = seat === 1 })
    })
    const played = choose(session, choose(session, completed(session), 'improvement'), 'A041_VegetableSlicer')
    expect(farmer(session).minorPlayed).toEqual([CARD_ID, 'A041_VegetableSlicer'])
    expect(farmer(session).resources.wood).toBe(0)
    expectTurnEnd(choose(session, played, 'set-first-player'))
    expect(session.state.players.map(({ startPlayer }) => startPlayer)).toEqual([true, false])
  })

  it('positive: the Drainage Mill lets the player build again, which can complete a second mill', () => {
    const session = wheel('Drainage', 'irrigation', (state, player) => {
      player.resources.wood = 4
      ownMill(state, 0, 'Cider', 'fruit-seeds', { tile: at(1, 4) })
    })
    accept(session, completed(session))
    const second = ok(session.commitSelectionChoice(0, { edges: ['V-1-4', 'H-2-4'] }))
    expectOffer(second, CARD_ID)
    const goods = changedGoods(session)
    accept(session, second)
    expect(goods()).toEqual({ fruit: 1, cider: 1 })
  })

  it('positive: offers both mills when one building completes them, in either order', () => {
    const start = () => {
      const session = irrigationGame((state, player) => {
        player.minorPlayed = [CARD_ID]
        player.resources.wood = 1
        ownMill(state, 0, 'Grain', 'grain-seeds', { tile: at(0, 4) })
        ownMill(state, 0, 'Furrow', 'farmland', { tile: at(1, 4) })
        player.canals = ['H-0-4', 'V-0-4', 'V-1-4', 'H-2-4']
      }, options)
      return { session, offered: buildCanals(session, ['H-1-4']) }
    }
    const { session, offered } = start()
    expect(waiting(offered).request.options?.map(({ labelKey }) => labelKey))
      .toEqual(['actions.farmland.name', 'actions.grain-seeds.name', 'ui.interactionOptionalSkip'])
    choose(session, choose(session, offered, 'farmland'), 'plow')
    const afterPlow = ok(session.commitSelectionChoice(0, { tile: at(0, 3) }))
    expectTurnEnd(choose(session, choose(session, afterPlow, 'grain-seeds'), 'sow'))
    expect(farmer(session).fields[0]!.stacks).toEqual([{ kind: 'grain', remaining: 3 }])

    const one = start()
    expectTurnEnd(choose(one.session, choose(one.session, one.offered, 'grain-seeds'), '__done__'))
    expect(farmer(one.session).fields).toEqual([])
  })

  it('does not occupy or use the space: no person, no mill bonus, no reaction to a use, also when it is occupied', () => {
    const session = wheel('Common', 'day-laborer', (state, player) => {
      space(state, 'day-laborer').resources.food = 2
      player.occupationPlayed = ['A140_Harpooner']
      player.minorPlayed = [CARD_ID, 'W039_MillwrightsTools', 'E082_Profiteering']
      const other = state.players[1]!
      const person = other.workers[0]!
      person.location = { type: 'actionSpace', spaceId: 'day-laborer' }
      addWorkerRef(space(state, 'day-laborer'), other.id, person.id)
    })
    const change = changedGoods(session)
    expectTurnEnd(accept(session, completed(session)))
    expect(change()).toEqual({ wood: -1, clay: 1, food: 2 })
    expect(usedSpaces(session)).toEqual(['irrigation'])
    expect(space(session.state, 'day-laborer').takenBy).toHaveLength(1)
    expect(farmer(session).cardStates[mill('Common')]?.counters ?? {}).toEqual({})
  })

  it('comes back after undo and continues in a restored session', () => {
    const session = wheel('Orchard', 'fruit-utilization', (_state, player) => { player.resources.fruit = 2 })
    expectSameAfterUndoAndRestore(session, () => completed(session), (entry, offered) => {
      accept(entry, offered)
      expectTurnEnd(pickTiles(entry, [at(1, 4), at(2, 4)]))
      expect(farmer(entry)).toMatchObject({ canals: ['H-1-4', 'V-0-4', FOURTH], resources: { fruit: 0, clay: 1 } })
      expect(farmer(entry).fruitTrees).toHaveLength(2)
    })
  })

  it('works in the harvest too', () => {
    const session = irrigationGame((state, player) => {
      enterHarvestRound(state)
      player.minorPlayed = [CARD_ID]
      ownMill(state, 0, 'Brine', 'fishing', { level: 3, goods: { food: 2, canal: 1 } })
      space(state, 'fishing').resources.food = 3
    }, options)
    ok(session.performRoundEnd())
    const offered = ok(session.commitSelectionChoice(0, { edges: [FOURTH] }))
    expectOffer(offered, CARD_ID)
    const before = farmer(session).resources.food
    const taken = choose(session, offered, 'collect')
    expect(farmer(session).resources.food).toBe(before + 3)
    answerHarvest(session, choose(session, taken, '__done__'))
  })

  it('shares its window with W026_Ditch and is offered once for each mill', () => {
    const session = manualOrderGame((state, player) => {
      player.minorPlayed = [CARD_ID, 'W026_Ditch']
      Object.assign(player.resources, { wood: 1, food: 5 })
      ownMill(state, 0, 'Cider', 'fruit-seeds', { level: 2 })
    }, options)
    const offered = buildCanals(session, ['V-0-4'])
    expectOffer(offered, 'W026_Ditch')
    accept(session, offered)
    const nested = ok(session.commitSelectionChoice(0, { edges: [FOURTH] }))
    expectOffer(nested, CARD_ID)
    const goods = changedGoods(session)
    expectTurnEnd(accept(session, nested))
    expect(goods()).toEqual({ fruit: 1, cider: 1, clay: 1 })

    const both = manualOrderGame((state, player) => {
      player.minorPlayed = [CARD_ID, 'W026_Ditch']
      player.resources.wood = 1
      ownMill(state, 0, 'Cider', 'fruit-seeds', { level: 3 })
    }, options)
    const window = buildCanals(both, [FOURTH])
    expectReactions(window, [CARD_ID, 'W026_Ditch'])
    accept(both, react(both, window, CARD_ID))
    expect(farmer(both).resources).toMatchObject({ fruit: 1, cider: 2 })
  })

  it('negative: a card that changes the price on a space does not change it for effects taken by this card', () => {
    const borrowed = (name: string, spaceId: string, cardId: string, goods: Partial<Resource>) => {
      const session = wheel(name, spaceId, (_state, player) => {
        player.minorPlayed.push(cardId)
        Object.assign(player.resources, goods)
      })
      return { session, offered: buildCanals(session, [FOURTH]) }
    }
    expectTurnEnd(borrowed('Orchard', 'fruit-utilization', 'W043_NaturalPhilosophy', { fruit: 0 }).offered)

    const trees = borrowed('Orchard', 'fruit-utilization', 'W043_NaturalPhilosophy', { fruit: 1 })
    accept(trees.session, trees.offered)
    expect(trees.session.commitSelectionChoice(0, { positions: [at(1, 4), at(2, 4)] }).ok).toBe(false)
    expectTurnEnd(pickTiles(trees.session, [at(1, 4)]))
    expect(farmer(trees.session).resources).toMatchObject({ fruit: 0, food: 5 })

    const canals = borrowed('Drainage', 'irrigation', 'W093_SolidSubstitute', { wood: 0, reed: 2, stone: 2 })
    const chosen = waiting(canals.offered).request.options!.find(({ effectPreview }) =>
      effectPreview?.kind === 'resourceExchange' || effectPreview?.kind === 'payment' ? effectPreview.resourcesPaid.reed : false)!
    const reward = ok(canals.session.resolveChoice(0, chosen.value))
    const clay = waiting(reward).request.options!.find(({ effectPreview }) =>
      effectPreview?.kind === 'resourceExchange' && effectPreview.resourcesGained?.clay)!
    expectTurnEnd(canals.session.resolveChoice(0, clay.value))
    expect(farmer(canals.session).resources).toMatchObject({ wood: 0, reed: 1, stone: 2, clay: 1 })
  })

  it('negative: nothing for another side, an empty space, another player or when declined', () => {
    const third = irrigationGame((state, player) => {
      player.minorPlayed = [CARD_ID]
      player.resources.wood = 2
      ownMill(state, 0, 'Cider', 'fruit-seeds')
    }, options)
    expectTurnEnd(buildCanals(third, ['H-1-4', 'V-0-4']))

    const elsewhere = wheel('Cider', 'fruit-seeds')
    expectTurnEnd(buildCanals(elsewhere, ['H-1-3']))

    const empty = wheel('Pug', 'clay-pit', state => { space(state, 'clay-pit').resources.clay = 0 })
    expectTurnEnd(buildCanals(empty, [FOURTH]))

    const inHand = wheel('Cider', 'fruit-seeds', (state, player) => {
      player.minorPlayed = []
      player.minorHand = [CARD_ID]
      state.players[1]!.minorPlayed = [CARD_ID]
    })
    expectTurnEnd(buildCanals(inHand, [FOURTH]))

    const declined = wheel('Cider', 'fruit-seeds')
    expectTurnEnd(skip(declined, completed(declined)))
    expect(farmer(declined).resources).toMatchObject({ fruit: 0, cider: 1 })
  })

  it('negative: a mill built on a space with water on all 4 sides did not get its 4th canal then', () => {
    const session = wheel('Cider', 'fruit-seeds', (_state, player) => {
      player.canals = ['H-0-4', 'H-1-4', 'V-0-4']
      player.fields = [field(0, 3)]
    })
    expectTurnEnd(buildCanals(session, ['H-1-3']))
  })
})
