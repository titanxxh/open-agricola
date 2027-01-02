import { afterEach, describe, expect, it } from 'vitest'
import type { BaseAnimalKey } from '../../shared/contract/animals'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { createDefaultRoomTiles } from '../../shared/domain/farmyard-geometry'
import { dispatchableGuests, grantGuest } from '../../shared/domain/guests'
import { familySize, setActiveWorkerCount } from '../../shared/domain/player'
import { addWorkerRef } from '../../shared/domain/space'
import { getHarvestRequirements } from '../../shared/session/harvest-requirements'
import { bonusScore } from './_helpers/card-play-lifecycle'
import { enterHarvestRound, irrigationVariants, ownMill, playFromHand, space } from './_helpers/irrigation-fixtures'
import {
  at, canPlayFromHand, disposeIrrigationSessions, exchangesBy, expectOffer, expectSameAfterUndoAndRestore, expectTurnEnd,
  farmer, follow, irrigationGame, restored, startNextRound, workOn,
} from './_helpers/irrigation-card-session'
import { confirmNextPlayer } from './_helpers/pending-confirms'
import { revealRoundSpaces } from './_helpers/session-fixtures'
import { accept, offers, ok, pick, skip, stock, waiting } from './_helpers/single-card-session'
import { takeNormalWorkerTurn } from './_helpers/supply-worker-turn'

const COT = 'W083_GuestCot'
const FAIR = 'W084_VillageFair'
const GATHERING = 'W098_FamilyGathering'
const FESTIVAL = 'W122_HarvestFestival'
const WHEEL = 'W123_WatermillWheel'
const HEARTH = 'Major_CookingHearth1'

afterEach(disposeIrrigationSessions)

const guests = (session: ReturnType<typeof irrigationGame>) =>
  dispatchableGuests(session.state, farmer(session)).map(guest => guest.sourceCardId)

describe.each(irrigationVariants)('W083 Guest Cot: %s', (_name, options) => {
  const cot = (cider: number) => irrigationGame((_state, player) => {
    player.minorHand = [COT, '__test_placeholder__']
    player.minorPlayed = ['W023_HouseBrew']
    player.resources.cider = cider
  }, options)

  it('positive: pays a cider, gets two food and keeps the Guest after passing the card', () => {
    const session = cot(1)
    expectTurnEnd(playFromHand(session, COT))
    expect(farmer(session).resources).toMatchObject({ cider: 0, food: 22 })
    expect(farmer(session, 1).minorHand).toContain(COT)
    expect(farmer(session, 1).guests ?? []).toEqual([])
    expect(guests(session)).toEqual([COT])

    ok(confirmNextPlayer(session))
    expectTurnEnd(session.takeAction(1, 'grain-seeds'))
    const turn = ok(confirmNextPlayer(session))
    expectTurnEnd(follow(session, turn, 'guest:1', 'day-laborer'))
    expect(space(session.state, 'day-laborer').takenBy).toEqual([{ playerId: farmer(session).id, workerId: 'guest:1', guest: true }])
    expect(farmer(session).resources).toMatchObject({ cider: 1, food: 24 })
    expect(guests(session)).toEqual([])
  })

  it('negative: without cider the card stays in hand', () => {
    const session = cot(0)
    expect(canPlayFromHand(session, COT)).toBe(false)
    expect(farmer(session).minorHand).toContain(COT)
    expect(farmer(session).resources.food).toBe(20)
    expect(guests(session)).toEqual([])
  })

  it('negative: the unused Guest expires when declining the last chance to dispatch it', () => {
    const session = irrigationGame((state, player) => {
      player.minorHand = [COT, '__test_placeholder__']
      workOn(state, 0, 'clay-pit')
      workOn(state, 1, 'forest', 'reed-bank')
    }, options)
    expectTurnEnd(playFromHand(session, COT))
    const lastChance = ok(confirmNextPlayer(session))
    expect(guests(session)).toEqual([COT])
    const declined = follow(session, lastChance, 'ui.interactionDecline')
    expect(declined.state.events).toContainEqual(expect.objectContaining({ type: 'guest.voided', cardId: COT }))
    expect(farmer(session).guests).toEqual([])
    const next = ok(confirmNextPlayer(session))
    expect(next.state.round).toBe(2)
    expect(guests(session)).toEqual([])
  })
})

describe.each(irrigationVariants)('W084 Village Fair: %s', (_name, options) => {
  const fair = (animals: BaseAnimalKey[], configure: (state: GameState, player: PlayerState) => void = () => {}) =>
    irrigationGame((state, player) => {
      state.round = 4
      player.minorHand = [FAIR, '__test_placeholder__']
      player.improvements = [HEARTH]
      player.resources.cider = 3
      player.pastures = animals.map((animalType, row) => ({ id: `pasture-${row}`, tiles: [at(row, 4)], animalType, animalCount: 1 }))
      for (const animal of animals) player.resources[animal] = 1
      configure(state, player)
    }, options)

  it.each<[BaseAnimalKey, number, number, number]>([
    ['sheep', 2, 1, 3],
    ['boar', 3, 2, 2],
    ['cattle', 4, 3, 1],
  ])('positive: cooks exactly one %s with the actual recipe and grants food, Guests and points', (animal, food, count, points) => {
    const session = fair(['sheep', 'boar', 'cattle'])
    expectSameAfterUndoAndRestore(session, () => playFromHand(session, FAIR), (entry, menu) => {
      expect(offers(menu).map(({ paid }) => paid)).toEqual([{ sheep: 1 }, { boar: 1 }, { cattle: 1 }, undefined])
      const end = pick(entry, menu, { paid: { [animal]: 1 } })
      expectTurnEnd(end)
      expect(farmer(entry).resources).toMatchObject({ [animal]: 0, cider: 0, food: 20 + food })
      expect(exchangesBy(entry, HEARTH)).toEqual([[{ [animal]: 1 }, { food }]])
      expect(bonusScore(end, FAIR)).toBe(points)
      expect(guests(entry)).toEqual(Array(count).fill(FAIR))
    })
  })

  it('rejects an old cooking offer after an anytime exchange uses the last sheep', () => {
    const session = fair(['sheep'])
    const old = offers(playFromHand(session, FAIR)).find(option => option.paid?.sheep)!
    const cooking = offers(ok(session.takeAnytimeAction(0, 'exchange'))).find(option => option.paid?.sheep)!
    const cooked = ok(session.resolveChoice(0, `bulk:${cooking.value.split(':')[1]}=1`))
    expect(farmer(session).resources).toMatchObject({ sheep: 0, food: 22 })
    expect(session.resolveChoice(0, old.value).ok).toBe(false)
    expectTurnEnd(skip(session, cooked))
    expect([guests(session), bonusScore(session.getState(), FAIR)]).toEqual([[], 0])
  })

  it('positive: grants three more Guests with five family members and four earlier Guests', () => {
    const session = fair(['cattle'], (state, player) => {
      setActiveWorkerCount(player, 5)
      for (const id of ['forest', 'clay-pit', 'reed-bank', 'fishing']) {
        const guest = grantGuest(player, { sourceCardId: COT, round: state.round })
        guest.dispatched = true
        addWorkerRef(space(state, id), player.id, guest.id)
      }
    })
    const end = accept(session, playFromHand(session, FAIR))
    expectTurnEnd(end)
    const owner = farmer(session)
    expect(owner.guests).toHaveLength(7)
    expect(dispatchableGuests(session.state, owner).map(({ id }) => id)).toEqual(['guest:5', 'guest:6', 'guest:7'])
    expect(familySize(owner)).toBe(5)
    expect(owner.rooms).toBe(2)
    expect(session.withCtx(() => getHarvestRequirements(session.state, owner))).toMatchObject({ food: 10 })
    expect(end.scores![0]!.categories.find(({ key }) => key === 'farmers')).toMatchObject({ quantity: 5, total: 15 })
  })

  it('negative: no conversion when declined or when only vegetables and horses can be cooked', () => {
    const declined = fair(['sheep'])
    const end = skip(declined, playFromHand(declined, FAIR))
    expectTurnEnd(end)
    expect(farmer(declined).resources).toMatchObject({ sheep: 1, food: 20, cider: 0 })
    expect([guests(declined), bonusScore(end, FAIR)]).toEqual([[], 0])
    const empty = fair([], (state, player) => {
      player.resources.vegetable = 1
      if (state.enableFarmersOfTheMoor) {
        player.improvements = ['Major_Moor_Cookhouse1']
        player.resources.horse = 1
        player.pastures = [{ id: 'stall', tiles: [at(1, 4)], animalType: 'horse', animalCount: 1 }]
      }
    })
    expectTurnEnd(playFromHand(empty, FAIR))
    expect(guests(empty)).toEqual([])
  })

  it('negative: a minor cookery and a major oven do not meet the cooking major prerequisite', () => {
    const session = fair(['sheep'], (_state, player) => {
      player.improvements = ['Major_ClayOven']
      player.minorPlayed = ['H061_SimpleFireplace']
    })
    expect(canPlayFromHand(session, FAIR)).toBe(false)
  })

  it('rejects the old recipe and offers the new one when Sheep Walker trades the sheep for a boar', () => {
    const session = fair(['sheep'], (_state, player) => { player.occupationPlayed = ['B104_SheepWalker'] })
    const menu = playFromHand(session, FAIR)
    const sheep = offers(menu).find(({ paid }) => paid?.sheep === 1)!
    const updated = pick(session, ok(session.takeAnytimeAction(0, 'exchange')), { gained: { boar: 1 } })
    expect(waiting(updated).request.options?.some(option => option.value === sheep.value && !option.disabled)).toBe(false)
    expect(session.resolveChoice(0, sheep.value).ok).toBe(false)
    expect(guests(session)).toEqual([])
    const end = pick(session, updated, { paid: { boar: 1 } })
    expectTurnEnd(end)
    expect([guests(session), bonusScore(end, FAIR)]).toEqual([[FAIR, FAIR], 2])
  })

  it('still offers food and points when Young Artist plays the card after the work phase', () => {
    const session = fair(['sheep'], (state, player) => {
      player.occupationPlayed = ['C171_YoungArtist']
      enterHarvestRound(state, 1)
    })
    const hand = follow(session, session.performRoundEnd(), 'actions.improvement.name')
    const menu = farmer(session).minorHand.includes(FAIR) ? follow(session, hand, FAIR) : hand
    const end = accept(session, menu)
    expect([bonusScore(end, FAIR), farmer(session).resources.food]).toEqual([3, 21])
    expect(farmer(session).guests ?? []).toEqual([])
    expect(session.state.events.some(event => event.type === 'guest.granted')).toBe(false)
  })
})

describe.each(irrigationVariants)('W098 Family Gathering: %s', (_name, options) => {
  const renovate = (rooms: number, cider: number) => irrigationGame((state, player) => {
    state.round = 6
    revealRoundSpaces(state, 'house-redevelopment')
    player.minorPlayed = [GATHERING]
    player.rooms = rooms
    player.roomTiles = createDefaultRoomTiles(rooms)
    Object.assign(player.resources, { cider, reed: 1, clay: rooms })
  }, options)

  it.each([[2, 1], [3, 1], [4, 2], [5, 2]])('positive: for %i rooms pays %i cider after renovating for one Guest', (rooms, cost) => {
    const session = renovate(rooms, 3)
    expectSameAfterUndoAndRestore(session, () => session.takeAction(0, 'house-redevelopment'), (entry, offered) => {
      expectOffer(offered, GATHERING)
      expect(farmer(entry).houseType).toBe('clay')
      expectTurnEnd(accept(entry, offered))
      expect(farmer(entry).resources).toMatchObject({ cider: 3 - cost, clay: 0, reed: 0 })
      expect(guests(entry)).toEqual([GATHERING])
    })
  })

  it('negative: no guest when short of cider, declining, or using another space', () => {
    const short = renovate(4, 1)
    expectTurnEnd(short.takeAction(0, 'house-redevelopment'))
    const declined = renovate(3, 1)
    expectTurnEnd(skip(declined, ok(declined.takeAction(0, 'house-redevelopment'))))
    const other = renovate(3, 1)
    expectTurnEnd(other.takeAction(0, 'day-laborer'))
    for (const entry of [short, declined, other]) {
      expect(farmer(entry).resources.cider).toBe(1)
      expect(guests(entry)).toEqual([])
    }
  })

  it('requires three occupations', () => {
    const canPlay = (count: number) => canPlayFromHand(irrigationGame((_state, player) => {
      player.minorHand = [GATHERING, '__test_placeholder__']
      player.occupationPlayed = ['A114_Conjurer', 'A115_ChiefForester', 'A116_WoodHarvester'].slice(0, count)
    }, options), GATHERING)
    expect([2, 3].map(canPlay)).toEqual([false, true])
  })
})

describe.each(irrigationVariants)('W122 Harvest Festival: %s', (_name, options) => {
  const harvest = (round: number, cider: number) => irrigationGame((state, player) => {
    player.minorPlayed = [FESTIVAL]
    player.improvements = ['Major_Well']
    player.resources.cider = cider
    enterHarvestRound(state, round)
  }, options)

  it('positive: pays at harvest end and dispatches next round after restoration', () => {
    const session = harvest(13, 1)
    const offer = startNextRound(session)
    expectOffer(offer, FESTIVAL)
    expect(offer.state.round).toBe(13)
    expect(guests(session)).toEqual([])
    for (const entry of [restored(session), session]) {
      const work = accept(entry, entry.getState())
      expect(work.state).toMatchObject({ round: 14, roundPhase: 'work' })
      expect(farmer(entry).resources.cider).toBe(0)
      expect(guests(entry)).toEqual([FESTIVAL])
      expect(work.state.events).toContainEqual(expect.objectContaining({ type: 'guest.granted', cardId: FESTIVAL, targetRound: 14 }))
      expectTurnEnd(follow(entry, work, 'guest:1', 'day-laborer'))
      expect(guests(entry)).toEqual([])
    }
  })

  it('negative: no guest on decline, without cider, after round 14 or outside a harvest', () => {
    const declined = harvest(4, 1)
    skip(declined, startNextRound(declined))
    expect([farmer(declined).resources.cider, guests(declined)]).toEqual([1, []])
    for (const [round, cider] of [[4, 0], [14, 1], [5, 1]]) {
      const session = harvest(round, cider)
      const next = startNextRound(session)
      expect(next.interaction.stateId).toBe(round === 14 ? 'gameover' : 'idle')
      expect([farmer(session).resources.cider, farmer(session).guests ?? []]).toEqual([cider, []])
    }
  })

  it('requires a major improvement', () => {
    const canPlay = (improvements: string[]) => canPlayFromHand(irrigationGame((_state, player) => {
      player.minorHand = [FESTIVAL, '__test_placeholder__']
      player.improvements = improvements
    }, options), FESTIVAL)
    expect([[], ['Major_Well']].map(canPlay)).toEqual([false, true])
  })
})

describe.each(irrigationVariants)('W123 Watermill Wheel: %s', (_name, options) => {
  const mills = (food: number) => irrigationGame((state, player) => {
    player.minorPlayed = [WHEEL]
    player.resources.food = food
    stock(state, 'clay-pit', { clay: 1 })
    stock(state, 'reed-bank', { reed: 1 })
    ownMill(state, 1, 'Pug', 'clay-pit')
    ownMill(state, 0, 'Fiber', 'reed-bank')
  }, options)

  it('positive: pays two food before taking clay and cannot pay again on a second mill space', () => {
    const session = mills(4)
    expectSameAfterUndoAndRestore(session, () => session.takeAction(0, 'clay-pit'), (entry, offered) => {
      expectOffer(offered, WHEEL)
      expect(farmer(entry).resources.clay).toBe(0)
      expectTurnEnd(accept(entry, offered))
      expect(farmer(entry).resources).toMatchObject({ food: 2, clay: 1 })
      expect(guests(entry)).toEqual([WHEEL])
    })
    expectTurnEnd(accept(session, ok(session.takeAction(0, 'clay-pit'))))
    ok(confirmNextPlayer(session))
    expectTurnEnd(session.takeAction(1, 'grain-seeds'))
    ok(confirmNextPlayer(session))
    expectTurnEnd(takeNormalWorkerTurn(session, 'reed-bank'))
    expect(farmer(session).resources).toMatchObject({ food: 2, reed: 1 })
    expect(guests(session)).toEqual([WHEEL])
  })

  it('negative: declining leaves the purchase available, but not without food or on a plain space', () => {
    const declined = mills(2)
    expectTurnEnd(skip(declined, ok(declined.takeAction(0, 'clay-pit'))))
    expect(guests(declined)).toEqual([])
    ok(confirmNextPlayer(declined))
    expectTurnEnd(declined.takeAction(1, 'grain-seeds'))
    ok(confirmNextPlayer(declined))
    expectOffer(ok(declined.takeAction(0, 'reed-bank')), WHEEL)
    expectTurnEnd(mills(1).takeAction(0, 'clay-pit'))
    expectTurnEnd(mills(2).takeAction(0, 'day-laborer'))
  })
})
