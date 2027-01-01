import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { deriveVirtualTileCol, getLogicalFields } from '../../shared/cards/helpers/card-field'
import { answerHarvest, enterHarvestRound, irrigationVariants, playFromHand } from './_helpers/irrigation-fixtures'
import { revealRoundSpaces } from './_helpers/session-fixtures'
import {
  at, disposeIrrigationSessions, expectOffer, expectSameAfterUndoAndRestore, expectTurnEnd, farmer, irrigationGame, restored, tree,
} from './_helpers/irrigation-card-session'
import { accept, endRound, field, ok, waiting } from './_helpers/single-card-session'

const CARD_ID = 'W034_Floodplain'
const TILE = at(-1, deriveVirtualTileCol(CARD_ID, 0))
type Crop = 'grain' | 'vegetable' | 'fruit'
type Interaction = Extract<SessionResponse['interaction'], { stateId: 'wait' }>
afterEach(disposeIrrigationSessions)

const onCard = (session: GameSession, seat = 0) => {
  const card = getLogicalFields(farmer(session, seat)).find(({ sourceCard }) => sourceCard === CARD_ID)!
  return { crops: card.stacks.map(({ kind, remaining }) => [kind, remaining]), food: card.food ?? 0 }
}
const planted = (player: PlayerState, crop: Crop, remaining: number, food: number) => {
  player.minorPlayed = [CARD_ID]
  player.cardStates[CARD_ID] = { extraData: { cardFieldStacks: [{ crop, remaining }] }, counters: { food } }
}
const foodMoves = (session: GameSession) => session.state.events.flatMap(event => event.type === 'resource.moved'
  && event.resources.food && event.from.kind === 'card' && event.from.cardId === CARD_ID
  ? [{ food: event.resources.food, to: event.to.kind, reason: event.reason }] : [])

describe.each(irrigationVariants)('W034 Floodplain: %s', (_name, options) => {
  const sower = (configure: (state: GameState, player: PlayerState) => void = () => {}) => irrigationGame((state, player) => {
    revealRoundSpaces(state, 'grain-utilization')
    player.minorPlayed = [CARD_ID]
    Object.assign(player.resources, { grain: 1, vegetable: 1 })
    configure(state, player)
  }, options)
  const sow = (session: GameSession, crop: Crop, ...others: { row: number; col: number; crop: Crop }[]) => {
    ok(session.takeAction(0, 'grain-utilization'))
    return ok(session.commitSelectionChoice(0, { crops: [{ ...TILE, crop }, ...others] }))
  }
  const harvest = (
    configure: (state: GameState, player: PlayerState) => void,
    answer: (interaction: Interaction, session: GameSession) => SessionResponse | undefined = () => undefined,
  ) => {
    const session = irrigationGame((state, player) => {
      enterHarvestRound(state)
      player.resources.food = 10
      player.fruitTrees = [tree(0, 1)]
      configure(state, player)
    }, options)
    let response = ok(session.performRoundEnd())
    for (let step = 0; step < 6 && response.interaction.stateId === 'wait'; step += 1) {
      const next = answer(response.interaction, session)
      if (!next) break
      response = ok(next)
    }
    const reaped = structuredClone(session.state.harvestReapSummary?.[farmer(session).id])
    answerHarvest(session, response)
    return { session, reaped }
  }
  const acceptThenPick = (cardId: string) => (interaction: Interaction, session: GameSession) => {
    if (interaction.sourceCard !== cardId) return
    if (interaction.request.kind === 'selection') return session.commitSelectionChoice(interaction.playerIndex, { positions: [TILE] })
    const option = interaction.request.options?.find(({ value }) => value !== '__skip__')
    return option && session.resolveChoice(interaction.playerIndex, option.value)
  }
  const reapedFood = (session: GameSession) => foodMoves(session).filter(({ to }) => to === 'player').reduce((sum, { food }) => sum + food, 0)

  it('positive: sowing on the card needs no water and places 2 food with the crop', () => {
    for (const [crop, amount] of [['grain', 3], ['vegetable', 2]] as const) {
      const session = sower()
      expectTurnEnd(sow(session, crop))
      expect(onCard(session)).toEqual({ crops: [[crop, amount]], food: 2 })
      expect(farmer(session).resources.food).toBe(20)
      expect(session.getState().state.players[0]!.cardStates[CARD_ID]?.counters).toEqual({ food: 2 })
    }
  })

  it('positive: the farmyard keeps its own water, and only the crops of a sowing bring food', () => {
    const session = sower((_state, player) => { player.fields = [field(0, 4)] })
    expectTurnEnd(sow(session, 'grain', { row: 0, col: 4, crop: 'vegetable' }))
    expect(farmer(session).fields[0]).toMatchObject({ stacks: [{ kind: 'vegetable', remaining: 2 }], food: 1 })
    expect(onCard(session)).toEqual({ crops: [['grain', 3]], food: 2 })

    const wood = sower((_state, player) => {
      player.minorPlayed = ['D075_WoodField']
      player.resources.wood = 1
    })
    ok(wood.takeAction(0, 'grain-utilization'))
    expectTurnEnd(wood.commitSelectionChoice(0, { crops: [{ ...at(-1, deriveVirtualTileCol('D075_WoodField', 0)), crop: 'wood' }] }))
    expect(farmer(wood).cardStates.D075_WoodField?.counters?.food ?? 0).toBe(0)
  })

  it('positive: also holds food with the fruit that W087_BerryBushes sows', () => {
    const session = sower((_state, player) => {
      player.minorPlayed.push('W087_BerryBushes')
      player.resources.fruit = 1
    })
    expectTurnEnd(sow(session, 'fruit'))
    expect(onCard(session)).toEqual({ crops: [['fruit', 2]], food: 2 })

    const { session: reaped } = harvest((_state, player) => planted(player, 'fruit', 1, 2))
    expect(onCard(reaped)).toEqual({ crops: [], food: 0 })
    expect(farmer(reaped).resources.fruit).toBe(1)
    expect(reapedFood(reaped)).toBe(2)
  })

  it('comes back after undo and is kept in a restored session', () => {
    const session = sower()
    const before = farmer(session).resources.grain
    expectSameAfterUndoAndRestore(session, () => session.takeAction(0, 'grain-utilization'), entry => {
      expectTurnEnd(entry.commitSelectionChoice(0, { crops: [{ ...TILE, crop: 'grain' }] }))
      expect(onCard(restored(entry))).toEqual({ crops: [['grain', 3]], food: 2 })
    })
    expect(onCard(session)).toEqual({ crops: [], food: 0 })
    expect(farmer(session).resources.grain).toBe(before)
  })

  it('positive: a harvest takes 1 crop and 1 food, and the rest of the food with the last crop', () => {
    const first = harvest((_state, player) => planted(player, 'grain', 3, 2))
    expect(onCard(first.session)).toEqual({ crops: [['grain', 2]], food: 1 })
    expect(first.reaped).toMatchObject({ resources: { grain: 1 }, fieldFood: 1 })
    expect(farmer(first.session).resources.grain).toBe(1)

    const last = harvest((_state, player) => planted(player, 'vegetable', 1, 2))
    expect(onCard(last.session)).toEqual({ crops: [], food: 0 })
    expect(last.reaped).toMatchObject({ resources: { vegetable: 1 }, fieldFood: 2 })
    expect(foodMoves(last.session)).toEqual([{ food: 2, to: 'player', reason: 'reap' }])
  })

  it('positive: E073_Scythe empties the card, food included', () => {
    const { session, reaped } = harvest((_state, player) => {
      planted(player, 'grain', 3, 2)
      player.minorPlayed.push('E073_Scythe')
    }, acceptThenPick('E073_Scythe'))
    expect(onCard(session)).toEqual({ crops: [], food: 0 })
    expect(reaped).toMatchObject({ resources: { grain: 3 }, fieldFood: 2 })
  })

  it.each([
    ['G067_GiantScarecrow', 'minorPlayed', 'grain'],
    ['H113_Gardener', 'occupationPlayed', 'vegetable'],
    ['E112_GrainThief', 'occupationPlayed', 'grain'],
  ] as const)('positive: gives its 1 food while %s leaves the crop there', (cardId, zone, crop) => {
    const { session, reaped } = harvest((_state, player) => {
      planted(player, crop, 1, 2)
      player[zone] = [...player[zone], cardId]
    }, acceptThenPick(cardId))
    expect(onCard(session)).toEqual({ crops: [[crop, 1]], food: 1 })
    expect(reaped).toMatchObject({ fieldFood: 1, harvestedPositions: [TILE] })
    expect(reapedFood(session)).toBe(1)
    expect(farmer(session).resources[crop]).toBe(1)
  })

  it('positive: the last crop that leaves outside a harvest hands over the food', () => {
    const session = irrigationGame((_state, player) => {
      planted(player, 'vegetable', 1, 2)
      player.minorPlayed.push('A070_LiftingMachine')
    }, options)
    endRound(session, acceptThenPick('A070_LiftingMachine'))
    expect(onCard(session)).toEqual({ crops: [], food: 0 })
    expect(farmer(session).resources).toMatchObject({ vegetable: 1, food: 22 })
    expect(foodMoves(session)).toEqual([{ food: 2, to: 'player', reason: 'cardEffect' }])
  })

  it('positive: C069_LandConsolidation takes the food off the card as it does off a field tile', () => {
    const session = irrigationGame((_state, player) => {
      planted(player, 'grain', 3, 2)
      player.minorPlayed.push('C069_LandConsolidation')
      player.fields = [{ ...field(0, 4, 'grain', 3), food: 1 }]
    }, options)
    for (const [tile, food] of [[TILE, 22], [at(0, 4), 23]] as const) {
      ok(session.takeAnytimeAction(0, 'C69-land-consolidation-anytime'))
      ok(session.commitSelectionChoice(0, { positions: [tile] }))
      expect(farmer(session).resources.food).toBe(food)
    }
    expect(onCard(session)).toEqual({ crops: [['vegetable', 1]], food: 0 })
    expect(farmer(session).fields).toEqual([field(0, 4, 'vegetable', 1)])
  })

  it('positive: C018_RollOverPlow discards the food with the crops', () => {
    const session = irrigationGame((_state, player) => {
      planted(player, 'grain', 3, 2)
      player.minorPlayed.push('C018_RollOverPlow')
      player.fields = [field(0, 3, 'grain', 1), field(0, 4, 'grain', 1)]
    }, options)
    ok(session.takeAnytimeAction(0, 'C18-roll-over-plow-anytime'))
    ok(session.commitSelectionChoice(0, { positions: [TILE] }))
    expect(onCard(session)).toEqual({ crops: [], food: 0 })
    expect(farmer(session).resources).toMatchObject({ food: 20, grain: 0 })
    expect(foodMoves(session)).toEqual([{ food: 2, to: 'supply', reason: 'discard' }])
  })

  it('counts as a field and its food as goods on it', () => {
    const fertilize = (food: number) => {
      const session = irrigationGame((_state, player) => {
        planted(player, 'grain', 1, food)
        player.minorHand = ['C008_PlantFertilizer', '__test_placeholder__']
      }, options)
      return { session, response: playFromHand(session, 'C008_PlantFertilizer') }
    }
    const dry = fertilize(0)
    expectOffer(dry.response, 'C008_PlantFertilizer')
    expectTurnEnd(accept(dry.session, dry.response))
    expect(onCard(dry.session)).toEqual({ crops: [['grain', 2]], food: 0 })
    const watered = fertilize(1)
    expectTurnEnd(watered.response)
    expect(onCard(watered.session)).toEqual({ crops: [['grain', 1]], food: 1 })

    const session = sower()
    expect(getLogicalFields(farmer(session)).map(({ id }) => id)).toEqual([`card:${CARD_ID}`])
  })

  it('is played for 1 wood with 2 occupations', () => {
    const shop = (occupations: number) => irrigationGame((_state, player) => {
      player.minorHand = [CARD_ID, '__test_placeholder__']
      player.occupationPlayed = ['__a__', '__b__'].slice(0, occupations)
      player.resources.wood = 1
    }, options)
    expect(playFromHand(shop(2), CARD_ID).state.players[0]).toMatchObject({ minorPlayed: [CARD_ID], resources: { wood: 0 } })
    expect(JSON.stringify(shop(1).takeAction(0, 'meeting-place').interaction)).not.toContain(CARD_ID)
  })

  it('negative: another card field gets no food, and a card in the hand is no field', () => {
    const session = sower((_state, player) => { player.minorPlayed = ['B068_Beanfield'] })
    ok(session.takeAction(0, 'grain-utilization'))
    expectTurnEnd(session.commitSelectionChoice(0, { crops: [{ ...at(-1, 2068), crop: 'vegetable' }] }))
    expect(farmer(session).cardStates.B068_Beanfield).toEqual({ extraData: { cardFieldStacks: [{ crop: 'vegetable', remaining: 2 }] } })

    const inHand = sower((_state, player) => {
      player.minorPlayed = []
      player.minorHand = [CARD_ID, '__test_placeholder__']
      player.fields = [field(0, 4)]
    })
    const { request } = waiting(ok(inHand.takeAction(0, 'grain-utilization')))
    expect(JSON.stringify(request)).not.toContain(CARD_ID)
    expect(inHand.commitSelectionChoice(0, { crops: [{ ...TILE, crop: 'grain' }] }).ok).toBe(false)
  })
})
