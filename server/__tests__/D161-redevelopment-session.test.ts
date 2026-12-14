import { describe, expect, it, onTestFinished } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { GameState } from '../../shared/contract/types'
import { confirmPlayerSwitch } from './_helpers/pending-confirms'
import { readCardResourceStats } from '../../shared/cards/helpers/card-state'
import { gainLeaf, payLeaf } from '../../shared/cards/helpers/pay-gain-node'
import { getChoiceOptions } from './_helpers/session-assertions'
import { createWorkSession, forkSession, loadTestCardImpls } from './_helpers/session-fixtures'

const BUYER = 'D161_CabbageBuyer'
const GREENHOUSE = 'B171_GreenhouseBuilder'
const HOUSE = 'house-redevelopment'
const FIREPLACE = 'Major_Fireplace1'
const EMBANKMENT = 'A005_ClayEmbankment'

function setup(configure?: (state: GameState) => void, playerCount = 2) {
  const session = createWorkSession({ options: { playerCount }, configure(state) {
    state.round = 6
    state.roundActionOrder = state.roundActionOrder.map((_, i) => i === 5 ? HOUSE : null)
    const actor = state.players[0]!
    actor.occupationPlayed = [BUYER]
    Object.assign(actor.resources, { food: 8, clay: 10, stone: 5, reed: 2, wood: 0 })
    configure?.(state)
  } })
  onTestFinished(() => session.dispose())
  return session
}

function play(session: GameSession, space: string, choices: string[], buyer?: {
  owner: number
  foodAtOffer: number
  decline?: boolean
}) {
  let response = session.takeAction(0, space)
  const prices: number[] = []
  for (let step = 0; step < 16; step++) {
    expect(response.ok, response.error).toBe(true)
    const interaction = response.interaction
    if (interaction.stateId !== 'wait' || interaction.request.kind === 'confirm-next-player') {
      expect(choices).toEqual([])
      return prices
    }
    const { request, playerIndex } = interaction
    if (request.kind === 'confirm-player-switch') {
      response = confirmPlayerSwitch(session)
      continue
    }
    if (request.kind !== 'choice' && request.kind !== 'select-trigger') throw new Error(request.kind)
    const options = request.options.filter(option => !option.disabled)
    const yes = options.filter(option => !['__skip__', '__pass__', 'cancel'].includes(option.value))
    let value: string
    if (interaction.sourceCard === BUYER && request.kind === 'choice') {
      expect(playerIndex).toBe(buyer?.owner ?? 0)
      expect(choices).toEqual([])
      if (buyer) expect(response.state.players[playerIndex]!.resources.food).toBe(buyer.foodAtOffer)
      const preview = yes[0]?.effectPreview
      if (preview?.kind !== 'resourceExchange') throw new Error('Missing vegetable exchange preview')
      prices.push(preview.resourcesPaid!.food!)
      value = buyer?.decline ? '__skip__' : yes[0]!.value
    } else if (options.some(option => option.value === choices[0])) {
      value = choices.shift()!
    } else {
      expect(yes.map(option => option.value)).toHaveLength(1)
      value = yes[0]!.value
    }
    response = session.resolveChoice(playerIndex, value)
  }
  throw new Error('Action did not finish')
}

describe.each([HOUSE, GREENHOUSE])('Cabbage Buyer on %s', space => {
  it.each([
    { owner: 0, card: '__skip__', food: 3, prices: [3], left: 0 },
    { owner: 0, card: FIREPLACE, food: 1, prices: [1], left: 0 },
    { owner: 0, card: EMBANKMENT, food: 3, prices: [2], left: 0 },
    { owner: 0, card: EMBANKMENT, food: 5, prices: [2], left: 2 },
    { owner: 0, card: EMBANKMENT, food: 2, prices: [], left: 1 },
    { owner: 0, card: FIREPLACE, food: 5, prices: [1], left: 5, decline: true },
    { owner: 1, card: FIREPLACE, food: 1, prices: [1], left: 0 },
  ])('after $card with $food food for seat $owner', ({ card, food, prices, left, owner, decline }) => {
    const session = setup(state => {
      const actor = state.players[0]!
      actor.occupationPlayed = [GREENHOUSE]
      if (card === EMBANKMENT) actor.minorHand = [card]
      state.players[owner]!.occupationPlayed.push(BUYER)
      state.players[owner]!.resources.food = food
    }, 5)
    const foodAtOffer = owner === 0 && card === EMBANKMENT ? food - 1 : food
    expect(play(session, space, [card], { owner, decline, foodAtOffer })).toEqual(prices)
    const { players, events } = session.state
    expect(players[0]!.houseType).toBe('clay')
    if (card === EMBANKMENT) expect(players[0]!.resources.clay).toBe(12)
    expect(players[owner]!.resources).toMatchObject({ food: left, vegetable: decline ? 0 : prices.length })
    if (owner) expect(players[0]!.resources).toMatchObject({ food: 8, vegetable: 0 })
    const builds = events.filter(event => event.type === 'farm.renovated' || event.type === 'card.played' || event.type === 'card.passed')
    expect(builds.map(event => event.type === 'farm.renovated' ? event.to : event.cardId))
      .toEqual(card === '__skip__' ? ['clay'] : ['clay', card])
  })
})

function directOffer(response: SessionResponse, card: string, playerIndex = 0) {
  expect(response.ok, response.error).toBe(true)
  expect(response.interaction).toMatchObject({
    stateId: 'wait', playerIndex, sourceCard: card, request: { kind: 'choice' },
  })
  const options = getChoiceOptions(response)
  expect(options).toHaveLength(2)
  expect(options.map(option => option.value)).toContain('__skip__')
  return options.find(option => option.value !== '__skip__')!
}

function declineAfterRestore(session: GameSession, card: string) {
  const restored = forkSession(session)
  onTestFinished(() => restored.dispose())
  directOffer(restored.getState(), card)
  const skipped = restored.resolveChoice(0, '__skip__')
  expect(skipped.ok, skipped.error).toBe(true)
  expect(skipped.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
  expect(readCardResourceStats(skipped.state.players[0]!, card)?.used ?? 0).toBe(0)
  expect(skipped.state.events.some(event => event.type === 'card.triggered' && event.cardId === card)).toBe(false)
  return skipped.state.players[0]!
}

it('offers the vegetable directly after a private renovation and counts only a purchase', () => {
  const session = setup(state => {
    state.round = 4
    state.players[0]!.minorPlayed = ['D023_PioneeringSpirit']
  })
  const buy = directOffer(session.takeAction(0, 'D023_PioneeringSpirit'), BUYER)
  expect(buy.effectPreview).toMatchObject({
    kind: 'resourceExchange', resourcesPaid: { food: 3 }, resourcesGained: { vegetable: 1 },
  })
  expect(declineAfterRestore(session, BUYER).resources).toMatchObject({ food: 8, vegetable: 0 })
  const purchased = session.resolveChoice(0, buy.value)
  expect(purchased.ok, purchased.error).toBe(true)
  expect(purchased.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
  expect(purchased.state.players[0]!.resources).toMatchObject({ food: 5, vegetable: 1 })
  expect(readCardResourceStats(purchased.state.players[0]!, BUYER)?.used).toBe(1)
})

it('honors a saved standalone purchase in the old Pioneering Spirit trigger order', () => {
  const original = setup(state => {
    state.round = 4
    state.players[0]!.minorPlayed = ['D023_PioneeringSpirit']
    state.players[0]!.occupationPlayed.push('A120_ClayHutBuilder')
  })
  loadTestCardImpls(original, { [BUYER]: { listeners: [{
    id: 'D161-cabbage-buyer-after-standalone-renovation',
    cardIds: [BUYER], scope: 'any', actions: ['renovate-house'], phases: ['after'],
    handler: () => ({
      sourceCard: BUYER,
      flow: { type: 'seq', optional: true, children: [
        payLeaf({ cardId: BUYER, cost: { food: 3 } }),
        gainLeaf(BUYER, { vegetable: 1 }),
      ] },
    }),
  }] } })
  const pending = original.takeAction(0, 'D023_PioneeringSpirit')
  expect(pending.interaction).toMatchObject({ request: { kind: 'select-trigger' } })
  const restored = forkSession(original)
  onTestFinished(() => restored.dispose())
  const buy = directOffer(restored.resolveChoice(0, BUYER), BUYER)
  expect(buy.effectPreview).toMatchObject({ resourcesPaid: { food: 3 }, resourcesGained: { vegetable: 1 } })
  const purchased = restored.resolveChoice(0, buy.value)
  expect(purchased.ok, purchased.error).toBe(true)
  expect(purchased.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
  expect(purchased.state.players[0]!.resources).toMatchObject({ food: 5, vegetable: 1 })
  expect(readCardResourceStats(purchased.state.players[0]!, BUYER)?.used).toBe(1)
})

it('restores the direct offer for the buyer even when another player renovated', () => {
  const session = setup(state => {
    state.round = 4
    state.players[0]!.minorPlayed = ['D023_PioneeringSpirit']
    state.players[0]!.occupationPlayed = []
    state.players[1]!.occupationPlayed = [BUYER]
    state.players[1]!.resources.food = 3
  })
  const renovation = session.takeAction(0, 'D023_PioneeringSpirit')
  expect(renovation.interaction).toMatchObject({ request: { kind: 'confirm-player-switch' } })
  const buy = directOffer(confirmPlayerSwitch(session), BUYER, 1)
  const restored = forkSession(session)
  onTestFinished(() => restored.dispose())
  expect(directOffer(restored.getState(), BUYER, 1)).toEqual(buy)
  const purchased = restored.resolveChoice(1, buy.value)
  expect(purchased.ok, purchased.error).toBe(true)
  expect(purchased.state.players[0]!.resources).toMatchObject({ food: 8, vegetable: 0 })
  expect(purchased.state.players[1]!.resources).toMatchObject({ food: 0, vegetable: 1 })
  expect(readCardResourceStats(purchased.state.players[1]!, BUYER)?.used).toBe(1)
})

it('counts the major improvement on a space reached through Carriage Trip', () => {
  const trip = 'C003_CarriageTrip'
  const session = setup(state => { state.players[0]!.minorHand = [trip, 'B004_WoodPile'] })
  expect(play(session, 'meeting-place', [trip, HOUSE, FIREPLACE])).toEqual([1])
  expect(session.state.players[0]!.resources).toMatchObject({ food: 7, vegetable: 1 })
})

it('prices the Dwelling Plan renovation separately from the one that played it', () => {
  const plan = 'D002_DwellingPlan'
  const session = setup(state => { state.players[0]!.minorHand = [plan] })
  expect(play(session, HOUSE, [plan])).toEqual([3, 2])
  expect(session.state.players[0]).toMatchObject({ houseType: 'stone', resources: { food: 2, vegetable: 2 } })
})

it('offers Plumber directly and charges the full vegetable price only after its discounted renovation', () => {
  const plumber = 'B128_Plumber'
  const session = setup(state => { state.players[0]!.occupationPlayed.push(plumber) })
  expect(session.takeAction(0, 'major-improvement').ok).toBe(true)
  const renovate = directOffer(session.resolveChoice(0, FIREPLACE), plumber)
  expect(declineAfterRestore(session, plumber)).toMatchObject({
    houseType: 'wood', resources: { clay: 8, reed: 2, food: 8, vegetable: 0 },
  })
  const renovated = session.resolveChoice(0, renovate.value)
  const buy = directOffer(renovated, BUYER)
  expect(renovated.state.players[0]).toMatchObject({ houseType: 'clay', resources: { clay: 8, reed: 1 } })
  expect(readCardResourceStats(renovated.state.players[0]!, plumber)?.used).toBe(1)
  expect(buy.effectPreview).toMatchObject({ resourcesPaid: { food: 3 }, resourcesGained: { vegetable: 1 } })
  const purchased = session.resolveChoice(0, buy.value)
  expect(purchased.ok, purchased.error).toBe(true)
  expect(purchased.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
  expect(purchased.state.players[0]!.resources).toMatchObject({ food: 5, vegetable: 1 })
})

it.each([2, 3])('previews each affordable Plumber target with Conservator and %i starting clay', clay => {
  const session = setup(state => {
    const player = state.players[0]!
    player.occupationPlayed.push('B128_Plumber', 'A087_Conservator')
    player.rooms = 3
    Object.assign(player.resources, { clay, reed: 1 })
  }, 4)
  expect(session.takeAction(0, 'major-improvement').ok).toBe(true)
  const renovate = directOffer(session.resolveChoice(0, FIREPLACE), 'B128_Plumber')
  expect(renovate.effectPreview).toMatchObject({
    kind: 'rule', description: { parts: [
      ...(clay === 3 ? [{ labelKey: 'ui.interactionRenovateToClay', effectPreview: { resourcesPaid: { clay: 1, reed: 1 } } }] : []),
      { labelKey: 'ui.interactionRenovateToStone', effectPreview: { resourcesPaid: { stone: 1, reed: 1 } } },
    ] },
  })
  let renovated = session.resolveChoice(0, renovate.value)
  if (clay === 3) {
    expect(getChoiceOptions(renovated).map(option => option.value)).toEqual(['clay', 'stone'])
    expect(renovated.state.players[0]!.houseType).toBe('wood')
    renovated = session.resolveChoice(0, 'stone')
  }
  directOffer(renovated, BUYER)
  expect(renovated.state.players[0]).toMatchObject({ houseType: 'stone', resources: { stone: 4, reed: 0 } })
})

it('uses the major price for a minor that also counts as a major', () => {
  const oven = 'D059_EarthOven'
  const session = setup(state => {
    state.players[0]!.minorHand = [oven]
    state.players[0]!.improvements = [FIREPLACE]
    state.availableMajorImprovements = state.availableMajorImprovements.filter(id => id !== FIREPLACE)
  })
  expect(play(session, HOUSE, [oven])).toEqual([1])
  expect(session.state.players[0]!.resources).toMatchObject({ food: 7, vegetable: 1 })
})

it('prices an occupied redevelopment space used through Imitator', () => {
  const session = setup(state => {
    state.players[0]!.occupationPlayed.push('E129_Imitator')
    for (const [index, space] of ['day-laborer', HOUSE].entries()) {
      const player = state.players[index]!
      state.actionSpaces.find(s => s.id === space)!.takenBy.push({ playerId: player.id, workerId: player.workers[0]!.id })
    }
  })
  expect(play(session, HOUSE, [FIREPLACE])).toEqual([1])
  expect(session.state.players[0]!.resources).toMatchObject({ food: 7, vegetable: 1 })
})

it('ignores a major improvement on the extra placement granted by Carriage Trip', () => {
  const trip = 'C003_CarriageTrip'
  const session = setup(state => { state.players[0]!.minorHand = [trip] })
  expect(play(session, HOUSE, [trip, 'major-improvement', FIREPLACE])).toEqual([2])
  expect(session.state.players[0]!.resources).toMatchObject({ food: 6, vegetable: 1 })
})

it('does not offer a purchase after an improvement alone', () => {
  const session = setup()
  expect(play(session, 'major-improvement', [FIREPLACE])).toEqual([])
  expect(session.state.players[0]!.resources).toMatchObject({ food: 8, vegetable: 0 })
})
