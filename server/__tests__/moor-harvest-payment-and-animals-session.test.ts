import { describe, expect, it, onTestFinished } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { writeCardExtraData } from '../../shared/cards/helpers/card-state'
import { createWorkSession, forkSession } from './_helpers/session-fixtures'
import { resolveNonSkipChoice, resolveSkipChoice } from './_helpers/trigger-select'
import { sessionOptions } from './_helpers/card-regression-session'
import { TEST_FUEL_EXCHANGE, TEST_FUEL_EXCHANGE_IMPLS } from './_helpers/test-fuel-exchange'

const setup = (round: number, configure: (player: PlayerState, state: GameState) => void, playerCount = 2) => {
  const session = createWorkSession({
    cardImpls: TEST_FUEL_EXCHANGE_IMPLS,
    options: { playerCount, enableFarmersOfTheMoor: true },
    configure(state) {
      state.round = round
      for (const player of state.players) {
        player.farmTerrain = []
        Object.assign(player.resources, {
          food: 10, fuel: 3, wood: 0, clay: 0, reed: 0, stone: 0, grain: 0, vegetable: 0,
        })
      }
      configure(state.players[0]!, state)
    },
  })
  onTestFinished(() => session.dispose())
  return session
}

const endRound = (session: GameSession) => {
  for (const player of session.state.players) markAllWorkersUsed(session.state, player)
  session.loadState(session.state)
  return session.performRoundEnd()
}

const skipUntilPayment = (session: GameSession, start: SessionResponse) => {
  let result = start
  for (let i = 0; i < 10; i++) {
    expect(result.ok, result.error).toBe(true)
    const prompt = result.interaction
    if (prompt.stateId !== 'wait' || prompt.request.kind !== 'choice') return result
    result = resolveSkipChoice(session, result)
  }
  throw new Error('Expected feeding or heating')
}

const pasture = (player: PlayerState, animalType: 'horse' | 'sheep', count = 2) => {
  player.resources[animalType] = count
  player.pastures = [{
    id: 'pasture-1', tiles: [{ row: 0, col: 1 }, { row: 0, col: 2 }], animalType, animalCount: count,
  }]
  player.fenceSegments = ['H-0-1', 'H-0-2', 'H-1-1', 'H-1-2', 'V-0-1', 'V-0-3']
    .map(edge => ({ edge, type: 'fence', source: { kind: 'own', ownerPlayerId: player.id } }))
}

describe('Spinning Mill and Lunchtime Beer', () => {
  const mill = 'M086_SpinningMill'
  const beer = 'E058_LunchtimeBeer'

  it.each([
    { skip: true, sheep: 0, required: 2 },
    { skip: true, sheep: 2, required: 2 },
    { skip: false, sheep: 0, required: 2 },
    { skip: false, sheep: 2, required: 1 },
  ])('uses only this harvest’s field phase (skipped $skip, sheep $sheep)', ({ skip, sheep, required }) => {
    const session = setup(7, player => {
      player.minorPlayed = [mill, beer]
      writeCardExtraData(player, mill, 'heatingRoomDiscount', 1)
      writeCardExtraData(player, mill, 'heatingRoomDiscountRound', 4)
      if (sheep) pasture(player, 'sheep', sheep)
    })
    const offer = endRound(session)
    expect(offer.interaction).toMatchObject({ sourceCard: beer })
    const choice = skip ? resolveNonSkipChoice(session, offer) : resolveSkipChoice(session, offer)
    const heat = skipUntilPayment(session, choice)
    expect(heat.interaction).toMatchObject({ playerIndex: 0, request: { kind: 'heating', required } })
    const paid = session.resolveChoice(0, 'confirm', { fuelUsed: required, woodToFuel: 0 })
    expect(paid.ok, paid.error).toBe(true)
    expect(paid.state.players[0]!.resources.fuel).toBe(3 - required)
  })
})

const stores = [
  { card: 'M090_WinterStorehouse', id: 'M090-winter-storehouse-anytime' },
  { card: 'M125_HardwareStore', id: 'M125-hardware-store-anytime' },
  { card: 'M126_CooperativeStore', id: 'M126-cooperative-store-anytime' },
]

const storeSession = (card: string, food: number, grain: number) => setup(4, player => {
  player.minorPlayed = [card]
  player.cardStates[card] = { counters: { usage: 2 } }
  Object.assign(player.resources, { food, grain, clay: 1 })
})

describe.each(stores)('$card usage counters', ({ card, id }) => {
  it('offers a counter before paying, including the post-reap window', () => {
    const session = storeSession(card, 1, 1)
    const offer = endRound(session)
    expect(offer.interaction.anytimeActions.map(a => a.id)).toContain(id)
    let use = session.takeAnytimeAction(0, id)
    expect(use.ok, use.error).toBe(true)
    if (card === 'M126_CooperativeStore') use = resolveNonSkipChoice(session, use)
    expect(use.state.players[0]!.cardStates[card]?.counters?.usage).toBe(1)
    if (card !== 'M090_WinterStorehouse') expect(use.state.players[0]!.resources.wood).toBe(1)
    const feed = skipUntilPayment(session, use)
    expect(feed.interaction).toMatchObject({ request: { kind: 'feed', foodUsed: card === 'M090_WinterStorehouse' ? 2 : 1 } })
  })

  it('keeps counters locked through feeding reactions, restore and animal placement', () => {
    const session = storeSession(card, 1, 0)
    const player = session.state.players[0]!
    player.minorPlayed.push('E053_BoarSpear')
    player.occupationPlayed = ['B104_SheepWalker']
    const room = player.roomTiles[0]!
    player.resources.sheep = 1
    player.houseAnimals = { [`${room.row}-${room.col}`]: 'sheep' }
    const feed = skipUntilPayment(session, endRound(session)).interaction
    if (feed.stateId !== 'wait' || feed.request.kind !== 'feed') throw new Error('Expected feeding')
    expect(feed.request).toMatchObject({ foodUsed: 1, remaining: 3 })
    const trade = feed.request.exchangeCatalog?.find(entry => entry.sourceId === 'B104_SheepWalker' && entry.to.boar === 1)
    if (!trade) throw new Error('Expected Sheep Walker')
    const reaction = session.resolveChoice(0, 'confirm', { selections: [
      { sourceId: trade.sourceId, exchangeIndex: trade.exchangeIndex, count: 1 },
    ] })
    expect(reaction.interaction).toMatchObject({ sourceCard: 'E053_BoarSpear', request: { kind: 'choice' } })
    expect(reaction.interaction.anytimeActions.map(a => a.id)).not.toContain(id)
    const restored = forkSession(session)
    onTestFinished(() => restored.dispose())
    expect(restored.takeAnytimeAction(0, id).ok).toBe(false)
    const placing = resolveSkipChoice(restored, restored.getState())
    const prompt = placing.interaction
    if (prompt.stateId !== 'wait' || prompt.request.kind !== 'animal-reorg') throw new Error('Expected boar placement')
    expect(prompt.anytimeActions.map(a => a.id)).not.toContain(id)
    expect(restored.takeAnytimeAction(0, id).ok).toBe(false)
    const done = restored.resolveChoice(0, 'confirm', { zones: prompt.request.zones })
    expect(done.ok, done.error).toBe(true)
    expect(done.state.players[0]!.cardStates[card]?.counters?.usage).toBe(2)
    expect(done.state.players[0]!.resources).toMatchObject({ food: 0, begging: 3, boar: 1 })
  })

  it('keeps the heating payment locked while placing an animal earned in that batch', () => {
    const session = storeSession(card, 4, 0)
    const player = session.state.players[0]!
    player.minorPlayed.push(TEST_FUEL_EXCHANGE)
    player.resources.fuel = 4
    let pending = skipUntilPayment(session, endRound(session))
    if (pending.interaction.stateId === 'wait' && pending.interaction.request.kind === 'feed') {
      pending = session.resolveChoice(0, 'confirm', { selections: [] })
    }
    const heat = pending.interaction
    if (heat.stateId !== 'wait' || heat.request.kind !== 'heating') throw new Error('Expected heating')
    const trade = heat.request.exchangeCatalog.find(entry => entry.sourceId === TEST_FUEL_EXCHANGE && entry.to.sheep === 1)
    if (!trade) throw new Error('Expected fuel-to-sheep recipe')
    const placing = session.resolveChoice(0, 'confirm', { fuelUsed: 2, selections: [
      { sourceId: trade.sourceId, exchangeIndex: trade.exchangeIndex, count: 1 },
    ] })
    expect(placing.ok, placing.error).toBe(true)
    const prompt = placing.interaction
    if (prompt.stateId !== 'wait' || prompt.request.kind !== 'animal-reorg') throw new Error('Expected sheep placement')
    expect(prompt.anytimeActions.map(a => a.id)).not.toContain(id)
    expect(session.takeAnytimeAction(0, id).ok).toBe(false)
    const result = session.resolveChoice(0, 'confirm', { zones: prompt.request.zones })
    expect(result.ok, result.error).toBe(true)
    expect(result.state.players[0]!.cardStates[card]?.counters?.usage).toBe(2)
    expect(result.state.players[0]!.resources).toMatchObject({ fuel: 0, sheep: 1 })
  })

  it('cannot spend a counter once food has been deducted', () => {
    const session = storeSession(card, 1, 1)
    const feed = skipUntilPayment(session, endRound(session))
    expect(feed.interaction).toMatchObject({ request: { kind: 'feed', foodUsed: 1, remaining: 3 } })
    expect(feed.interaction.anytimeActions.map(a => a.id)).not.toContain(id)
    const denied = session.takeAnytimeAction(0, id)
    expect(denied.ok).toBe(false)
    expect(denied.state.players[0]!.cardStates[card]?.counters?.usage).toBe(2)
    expect(denied.state.players[0]!.resources).toMatchObject({ food: 0, wood: 0, clay: 1 })
    const heat = session.resolveChoice(0, 'confirm', { selections: [] })
    expect(heat.state.players[0]!.resources.begging).toBe(3)
    expect(heat.interaction).toMatchObject({ request: { kind: 'heating' } })
    const offered = heat.interaction.anytimeActions.map(a => a.id)
    expect(offered).toContain('discard-goods')
    expect(offered).not.toContain(id)
    expect(session.takeAnytimeAction(0, id).ok).toBe(false)
  })
})

it.each(['feed', 'heating'] as const)('lets another player exchange wood and use Winter Storehouse before deciding whether to buy reed from the payer during %s', payment => {
  const session = setup(4, (player, state) => {
    player.occupationPlayed = ['D159_ReedSeller']
    Object.assign(player.resources, { food: 1, reed: 1 })
    const buyer = state.players[1]!
    buyer.minorPlayed = ['M090_WinterStorehouse']
    buyer.cardStates.M090_WinterStorehouse = { counters: { usage: 1 } }
    Object.assign(buyer.resources, { food: 1, wood: 1 })
  }, 4)
  let response = endRound(session)
  for (let step = 0; step < 12; step++) {
    const i = response.interaction
    if (i.stateId !== 'wait' || i.request.kind === payment) break
    response = i.request.kind === 'feed' ? session.resolveChoice(i.playerIndex, 'confirm', { selections: [] })
      : i.request.kind === 'confirm-player-switch' ? session.resolveChoice(i.request.fromPlayerIndex, 'confirm')
        : resolveSkipChoice(session, response)
  }
  expect(response.interaction).toMatchObject({ playerIndex: 0, request: { kind: payment, ...(payment === 'feed' ? { remaining: 3 } : { required: 2 }) } })
  response = session.takeAnytimeAction(0, 'D159-reed-seller-anytime')
  const offer = response.interaction
  if (offer.stateId === 'wait' && offer.request.kind === 'confirm-player-switch') {
    response = session.resolveChoice(offer.request.fromPlayerIndex, 'confirm')
  }
  expect(response.interaction).toMatchObject({ playerIndex: 1, sourceCard: 'D159_ReedSeller' })
  expect(sessionOptions(response).find(choice => choice.value === 'buy')?.disabled).toBe(true)
  expect(response.interaction.anytimeActions.find(({ id }) => id === 'exchange')?.descriptionPreview).toMatchObject({
    effectPreview: { choices: [{ resourcesPaid: { wood: 1 }, resourcesGained: { fuel: 1 } }] },
  })
  const use = session.takeAnytimeAction(1, 'M090-winter-storehouse-anytime')
  expect(use.ok, use.error).toBe(true)
  expect(use.state.players[1]!.resources.food).toBe(2)
  expect(sessionOptions(use).find(choice => choice.value === 'buy')?.disabled).not.toBe(true)
  const restored = forkSession(session)
  onTestFinished(() => restored.dispose())
  let sold = restored.resolveChoice(1, 'buy')
  for (let step = 0; step < 6; step++) {
    expect(sold.ok, sold.error).toBe(true)
    const i = sold.interaction
    if (i.stateId !== 'wait' || i.request.kind === payment) break
    sold = i.request.kind === 'confirm-player-switch'
      ? restored.resolveChoice(i.request.fromPlayerIndex, 'confirm')
      : restored.resolveChoice(i.playerIndex, 'decline')
  }
  expect(sold.interaction).toMatchObject({ playerIndex: 0, request: { kind: payment } })
  expect(sold.state.players[0]!.resources).toMatchObject({ food: 2, reed: 0 })
  expect(restored.resolveChoice(0, 'confirm', { fuelUsed: payment === 'heating' ? 2 : 0, selections: [] }).ok).toBe(true)
  expect(restored.state.players[0]!.sickWorkerIds ?? []).toEqual([])
})

it('Winter Storehouse cannot refill an empty balance in the middle of paying four food', () => {
  const session = storeSession('M090_WinterStorehouse', 2, 0)
  const result = skipUntilPayment(session, endRound(session))
  expect(result.interaction).toMatchObject({ request: { kind: 'heating' } })
  expect(result.state.players[0]!.resources).toMatchObject({ food: 0, begging: 2 })
  expect(sessionOptions(result)).toEqual([])
})

describe('Night Pasture borrows only eligible parents', () => {
  const night = 'M033_NightPasture'
  const bog = 'M084_BogPony'

  it.each([
    { lying: false, home: 0, breeds: true },
    { lying: true, home: 0, breeds: false },
    { lying: true, home: 2, breeds: true },
  ])('checks the guest’s horses before transferring a parent (lying $lying, at home $home)', ({ lying, home, breeds }) => {
    const session = setup(4, (owner, state) => {
      owner.minorPlayed = [night]
      owner.resources.horse = 1
      const room = owner.roomTiles[0]!
      owner.houseAnimals = { [`${room.row}-${room.col}`]: 'horse' }
      const guest = state.players[1]!
      guest.minorPlayed = [bog]
      guest.improvements = ['Major_Fireplace1']
      if (home) pasture(guest, 'horse', home)
      guest.resources.horse = home + 1
      const id = `card:${night}:owner:${owner.id}:animalOwner:${guest.id}`
      writeCardExtraData(owner, night, 'animalCountsByZone', {
        [id]: {
          animalCounts: { horse: 1 }, ownerPlayerId: owner.id, animalOwnerPlayerId: guest.id,
          cardId: night, capacity: 1, allowedAnimalType: null,
        },
      })
      state.currentPlayerIndex = 1
    })
    if (lying) {
      const start = session.takeAnytimeAction(1, 'M084-bog-pony-anytime')
      expect(start.ok, start.error).toBe(true)
      expect(start.state.players[1]!.resources.fuel).toBe(5)
    }
    let result = endRound(session)
    let births = 0
    for (let i = 0; i < 20 && result.state.round === 4; i++) {
      const prompt = result.interaction
      if (prompt.stateId !== 'wait') throw new Error('Expected a harvest prompt')
      const { playerIndex, request } = prompt
      if (request.kind === 'animal-reorg') {
        births++
        expect(playerIndex).toBe(0)
        const zone = request.zones.find(z => z.cardId === night)!
        result = session.resolveChoice(0, 'confirm', { zones: [
          { id: zone.id, zoneType: 'card', cardId: night, animalType: 'horse', animalCount: 2 },
        ] })
      } else if (request.kind === 'heating') {
        result = session.resolveChoice(playerIndex, 'confirm', { fuelUsed: request.required, woodToFuel: 0 })
      } else if (request.kind === 'feed') {
        result = session.resolveChoice(playerIndex, 'confirm', { selections: [] })
      } else {
        result = session.resolveChoice(playerIndex, request.kind === 'choice' ? '__skip__' : 'confirm')
      }
      expect(result.ok, result.error).toBe(true)
    }
    expect(result.state.round).toBe(5)
    expect(births).toBe(breeds ? 1 : 0)
    expect(result.state.players[0]!.resources.horse).toBe(breeds ? 2 : 1)
    expect(result.state.players[1]!.resources.horse).toBe(home + 1)
    if (lying) expect(result.state.players[1]!.cardStates[bog]?.extraData?.lyingHorseCount).toBe(1)
  })
})

describe('Gypsy’s Crock counts goods in one cooking batch', () => {
  const crock = 'C053_GypsysCrock'
  const butchery = 'M106_HorseButchery'
  const recipe = 'M107_PotRoastRecipe'

  it.each([
    { source: butchery, times: 1, paid: 2, food: 6 },
    { source: butchery, times: 2, paid: 2, food: 5 },
    { source: butchery, times: 2, paid: 4, food: 12 },
    { source: butchery, times: 1, paid: 1, food: 2 },
    { source: recipe, times: 2, paid: 2, food: 5 },
    { source: recipe, times: 1, paid: 1, food: 2 },
  ])('$source cooks $paid horses in $times trade(s)', ({ source, times, paid, food }) => {
    const session = setup(10, player => {
      player.minorPlayed = [crock, source]
      if (source === recipe) player.improvements = ['Major_Fireplace1']
      pasture(player, 'horse', paid)
    })
    const menu = session.takeAnytimeAction(0, 'exchange')
    const item = sessionOptions(menu).find(o => o.sourceCard === source &&
      o.effectPreview?.kind === 'resourceExchange' && o.effectPreview.resourcesPaid?.horse === paid &&
      o.value.endsWith(':' + times))
    expect(item).toBeDefined()
    const done = session.resolveChoice(0, `bulk:${item!.value.split(':')[1]}=${times}`)
    expect(done.ok, done.error).toBe(true)
    const player = done.state.players[0]!
    expect(player.resources.horse).toBe(0)
    expect(player.resources.food).toBe(10 + food)
    expect(player.cardStates[crock]?.extraData?.cookedCount ?? 0).toBe(0)
  })

  it('Pot Roast Recipe alone is not a cooking facility', () => {
    const session = setup(10, player => {
      player.minorPlayed = [crock, recipe]
      pasture(player, 'horse')
    })
    const menu = session.takeAnytimeAction(0, 'exchange')
    expect(sessionOptions(menu).some(o => o.sourceCard === recipe)).toBe(false)
    expect(menu.state.players[0]!.resources).toMatchObject({ horse: 2, food: 10 })
  })
})

describe.each([2, 4])('Animal types with Farmers of the Moor (%i players)', count => {
  const silage = 'A084_Silage'
  const pellets = 'D084_FeedPellets'
  const expert = 'E138_LivestockExpert'

  it.each([1, 2])('Silage breeds from %i standing horses only when eligible', standing => {
    const session = setup(5, player => {
      player.minorPlayed = [silage]
      player.resources.grain = 1
      player.fields = [1, 2].map(col => ({ row: 1, col, stacks: [] }))
      pasture(player, 'horse', standing)
    }, count)
    const offer = endRound(session)
    if (standing < 2) {
      expect(offer.state.round).toBe(6)
      expect(offer.state.players[0]!.resources).toMatchObject({ horse: 1, grain: 1 })
      return
    }
    expect(offer.interaction).toMatchObject({ sourceCard: silage })
    const born = resolveNonSkipChoice(session, offer)
    expect(born.interaction).toMatchObject({ request: { kind: 'animal-reorg' } })
    expect(born.state.players[0]!.resources).toMatchObject({ horse: 3, grain: 0 })
  })

  it.each([0, 1])('Feed Pellets checks the vegetable payment (%i available)', vegetable => {
    const session = setup(7, player => {
      player.minorPlayed = [pellets]
      player.resources.vegetable = vegetable
      pasture(player, 'horse')
    }, count)
    let result = endRound(session)
    for (let i = 0; i < 12; i++) {
      const prompt = result.interaction
      if (prompt.stateId !== 'wait' || prompt.request.kind !== 'choice' || prompt.sourceCard === pellets) break
      result = resolveSkipChoice(session, result)
    }
    if (!vegetable) {
      expect(result.interaction).toMatchObject({ request: { kind: 'heating' } })
      expect(result.state.players[0]!.resources.horse).toBe(2)
      return
    }
    expect(result.interaction).toMatchObject({ sourceCard: pellets })
    const received = resolveNonSkipChoice(session, result)
    expect(received.interaction).toMatchObject({ request: { kind: 'animal-reorg' } })
    expect(received.state.players[0]!.resources).toMatchObject({ vegetable: 0, horse: 3 })
    const prompt = received.interaction
    if (prompt.stateId !== 'wait' || prompt.request.kind !== 'animal-reorg') throw new Error('Expected animal placement')
    const zones = prompt.request.zones.map(zone => zone.id === 'pasture-1'
      ? { ...zone, animalType: 'horse' as const, animalCount: 3 } : zone)
    const placed = session.resolveChoice(0, 'confirm', { zones })
    expect(placed.ok, placed.error).toBe(true)
    expect(placed.state.players[0]!.resources.horse).toBe(3)
    expect(placed.state.events.filter(e =>
      e.type === 'resource.exchanged' && e.exchangeSource === pellets,
    )).toMatchObject([{ paid: { vegetable: 1 }, gained: { horse: 1 } }])
  })

  it.each([11, 12])('Livestock Expert observes the last eligible round (%i)', round => {
    const session = setup(round, player => {
      player.occupationHand = [expert]
      pasture(player, 'horse')
    }, count)
    let result = session.takeAction(0, 'lessons')
    if (sessionOptions(result).some(o => o.value === expert)) result = session.resolveChoice(0, expert)
    expect(result.ok, result.error).toBe(true)
    expect(result.state.players[0]!.occupationPlayed).toContain(expert)
    expect(result.state.players[0]!.resources.horse).toBe(round === 11 ? 4 : 2)
    expect(result.interaction).toMatchObject({ request: { kind: round === 11 ? 'animal-reorg' : 'confirm-next-player' } })
  })
})
