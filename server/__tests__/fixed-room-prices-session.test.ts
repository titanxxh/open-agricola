import { afterEach, describe, expect, it } from 'vitest'
import { emptyResources } from '../../shared/contract/state-constants'
import type { Resource } from '../../shared/contract/types'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import { createWorkSession } from './_helpers/session-fixtures'
import { assertRejectedUnchanged, confirmNext } from './_helpers/session-assertions'

type Price = Partial<Resource>
type RoomSetup = {
  minor?: string[]
  occupations?: string[]
  material?: 'wood' | 'clay' | 'stone'
  round?: number
}
type Scenario = RoomSetup & {
  count?: number
  prices: Price[]
}
const sessions: GameSession[] = []
const positions = [{ row: 1, col: 1 }, { row: 2, col: 1 }]
const options = (response: SessionResponse) => response.interaction.stateId === 'wait' && response.interaction.request.kind === 'choice'
  ? response.interaction.request.options : []
const normalized = (price: Price) => Object.fromEntries(Object.entries(price).filter(([, amount]) => amount !== 0).sort(([left], [right]) => left.localeCompare(right)))
const priceKeys = (prices: Price[]) => prices.map(price => JSON.stringify(normalized(price))).sort()

function prepare(scenario: RoomSetup, resources: Price = { wood: 99, clay: 99, stone: 99, reed: 99, food: 99 }) {
  const material = scenario.material ?? 'wood'
  const session = createWorkSession({
    seed: 1636,
    options: {
      playerCount: 2,
      enableFarmersOfTheMoor: scenario.minor?.includes('M036_PeatMoss') ?? false,
    },
    configure(state) {
      state.round = scenario.round ?? 8
      for (const player of state.players) {
        player.minorPlayed = []
        player.occupationPlayed = []
        player.cardStates = {}
        player.farmTerrain = []
      }
      const payer = state.players[0]!
      payer.resources = { ...emptyResources, ...resources }
      payer.minorPlayed = scenario.minor ?? []
      payer.occupationPlayed = scenario.occupations ?? []
      payer.houseType = material
    },
  })
  sessions.push(session)
  expect(session.state.players).toHaveLength(2)
  return session
}

function open(session: GameSession) {
  let response = session.takeAction(0, 'farm-expansion')
  expect(response.ok, response.error).toBe(true)
  const branch = options(response).find(option => option.labelKey === 'actions.construct.name')
  if (branch) response = session.resolveChoice(0, branch.value)
  expect(response.interaction).toMatchObject({ stateId: 'wait', request: { kind: 'farm-select', farm: { farmType: 'room' } } })
  return response
}

function finish(session: GameSession, response: SessionResponse) {
  const done = options(response).find(option => option.value === '__done__' || option.value === '__skip__')
  if (done) response = session.resolveChoice(0, done.value)
  return response
}

afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

it('keeps the room draft open after an unaffordable submission and accepts a smaller build', () => {
  const session = prepare({}, { wood: 5, reed: 2 })
  const selection = open(session)
  const rooms = [{ row: 1, col: 1 }, { row: 1, col: 2 }, { row: 1, col: 3 }]
  expect(selection.interaction).toMatchObject({
    request: { farm: { maxSelections: 13, selectableTiles: expect.arrayContaining(rooms) } },
  })
  expect(session.validateFarmChoice('room', 'p1', { rooms }).valid).toBe(true)
  const rejected = assertRejectedUnchanged(session, () => session.commitSelectionChoice(0, { rooms }))
  expect(rejected.error).toBe('log.buildRoomFail')
  const result = session.commitSelectionChoice(0, { rooms: rooms.slice(0, 1) })
  expect(result.ok, result.error).toBe(true)
  expect(result.state.players[0]).toMatchObject({ rooms: 3, resources: emptyResources })
})

it('admits House Artist when only two different room prices together can use the Resource Hoarder stack', () => {
  const hoarder = 'E123_ResourceHoarder'
  const session = createWorkSession({
    seed: 4242,
    options: { playerCount: 4 },
    configure(state) {
      state.round = 12
      const player = state.players[0]!
      player.houseType = 'clay'
      player.resources = { ...emptyResources }
      player.minorPlayed = ['D015_ClaySupports']
      player.occupationPlayed = ['A149_HouseArtist', 'B126_Carpenter', 'C122_Bricklayer', hoarder]
      player.cardStates[hoarder] = { stack: ['stone', 'clay', 'stone', 'reed', 'wood', 'clay'] }
      state.actionSpaces.find(space => space.id === 'traveling-players')!.resources.food = 2
    },
  })
  sessions.push(session)
  const trigger = session.takeAction(0, 'traveling-players')
  const build = options(trigger).find(option => !option.disabled && option.value !== '__skip__')
  expect(build).toBeDefined()
  const selection = session.resolveChoice(0, build!.value)
  expect(selection.interaction).toMatchObject({ request: { kind: 'farm-select', farm: { farmType: 'room', maxSelections: 13 } } })
  assertRejectedUnchanged(session, () => session.commitSelectionChoice(0, { rooms: positions.slice(0, 1) }))
  const result = session.commitSelectionChoice(0, { rooms: positions })
  expect(result.ok, result.error).toBe(true)
  expect(result.state.players[0]).toMatchObject({
    rooms: 4, resources: { ...emptyResources, food: 2 }, cardStates: { [hoarder]: { stack: ['stone', 'clay', 'stone'] } },
  })
  expect(result.state.events.filter(event => event.type === 'resource.paid' && event.paymentFor === 'construct'))
    .toMatchObject([{ resources: {}, bonusChoiceIndex: { [hoarder]: 3 } }])
})

describe("Carpenter's Hammer with Carpenter and Bricklayer", () => {
  const hammer = 'A014_CarpentersHammer'
  const setup = (clay: number, reed = 4) => prepare({
    round: 7, material: 'clay', minor: [hammer], occupations: ['B126_Carpenter', 'C122_Bricklayer'],
  }, { clay, reed })
  const tiles = [...positions, { row: 0, col: 0 }]

  it.each([
    { clay: 1, count: 1, paid: { clay: 1, reed: 2 }, left: { clay: 0, reed: 2 } },
    { clay: 1, count: 2, paid: { reed: 2 }, left: { clay: 1, reed: 2 } },
    { clay: 1, count: 3, paid: { reed: 4 }, left: { clay: 1, reed: 0 } },
    { clay: 0, count: 2, paid: { reed: 2 }, left: { clay: 0, reed: 2 } },
    { clay: 0, count: 3, paid: { reed: 4 }, left: { clay: 0, reed: 0 } },
  ])('builds $count rooms from $clay clay and 4 reed without a payment prompt', ({ clay, count, paid, left }) => {
    const session = setup(clay)
    expect(session.getActionAvailability(0)['farm-expansion']).toBe(true)
    const selection = open(session)
    expect(selection.interaction).toMatchObject({ request: { farm: { maxSelections: 13, selectableTiles: expect.arrayContaining(tiles) } } })
    if (clay === 0) {
      const single = { rooms: tiles.slice(0, 1) }
      expect(session.validateFarmChoice('room', 'p1', single).valid).toBe(true)
      assertRejectedUnchanged(session, () => session.commitSelectionChoice(0, single))
    }
    const rooms = tiles.slice(0, count)
    expect(session.validateFarmChoice('room', 'p1', { rooms }).valid).toBe(true)
    const result = session.commitSelectionChoice(0, { rooms })
    expect(result.ok, result.error).toBe(true)
    expect(result.interaction).toMatchObject({ stateId: 'wait', request: { kind: 'confirm-next-player' } })
    expect(result.state.players[0]).toMatchObject({ rooms: 2 + count, roomTiles: expect.arrayContaining(rooms), resources: { ...emptyResources, ...left } })
    expect(result.state.events.filter(event => event.type === 'resource.paid' && event.paymentFor === 'construct'))
      .toMatchObject([{ actorPlayerId: 'p1', resources: paid }])
    if (count === 2) {
      expect(result.state.players[0]!.cardStates).toMatchObject({
        B126_Carpenter: { extraData: { resourceStats: { saved: { clay: 4 } } } },
        C122_Bricklayer: { extraData: { resourceStats: { saved: { clay: 4 } } } },
        [hammer]: { extraData: { resourceStats: { saved: { clay: 2, reed: 2 } } } },
      })
    }
  })

  it('allows only two rooms with exactly two reed and no clay', () => {
    const session = setup(0, 2)
    expect(open(session).interaction).toMatchObject({ request: { farm: { maxSelections: 13 } } })
    assertRejectedUnchanged(session, () => session.commitSelectionChoice(0, { rooms: tiles }))
    const result = session.commitSelectionChoice(0, { rooms: positions })
    expect(result.ok, result.error).toBe(true)
    expect(result.state.players[0]).toMatchObject({ rooms: 4, resources: emptyResources })
  })

  it('keeps Farm Expansion unavailable when even two rooms are short one reed', () => {
    const session = setup(0, 1)
    expect(session.getActionAvailability(0)['farm-expansion']).toBe(false)
    assertRejectedUnchanged(session, () => session.takeAction(0, 'farm-expansion'))
  })
})

describe('complete room prices', () => {
  const cases: Array<Scenario & { name: string }> = [
    { name: 'Parlor and Carpenter choose one price', minor: ['B013_CarpentersParlor'], occupations: ['B126_Carpenter'], prices: [{ wood: 2, reed: 2 }] },
    { name: 'both rooms use the full Parlor price', minor: ['B013_CarpentersParlor'], occupations: ['B126_Carpenter'], count: 2, prices: [{ wood: 4, reed: 4 }] },
    { name: 'Carpenter and Plasterer do not combine clay discounts', occupations: ['B126_Carpenter', 'D121_ClayPlasterer'], material: 'clay', prices: [{ clay: 3, reed: 2 }] },
    { name: 'Parlor and Extender retain incomparable prices', minor: ['B013_CarpentersParlor'], occupations: ['C128_WoodenHutExtender'], prices: [{ wood: 2, reed: 2 }, { wood: 3, reed: 1 }] },
    { name: 'Parlor and Peat Moss retain incomparable prices', minor: ['B013_CarpentersParlor', 'M036_PeatMoss'], prices: [{ wood: 2, reed: 2 }, { wood: 3, reed: 1 }] },
    { name: 'Peat Moss and Extender use one complete price', minor: ['M036_PeatMoss'], occupations: ['C128_WoodenHutExtender'], prices: [{ wood: 3, reed: 1 }] },
    { name: 'Carpenter and Supports retain the clay in each alternative', minor: ['D015_ClaySupports'], occupations: ['B126_Carpenter'], material: 'clay', prices: [{ clay: 3, reed: 2 }, { clay: 2, wood: 1, reed: 1 }] },
    { name: 'Plasterer and Supports retain the clay in each alternative', minor: ['D015_ClaySupports'], occupations: ['D121_ClayPlasterer'], material: 'clay', prices: [{ clay: 3, reed: 2 }, { clay: 2, wood: 1, reed: 1 }] },
    { name: 'genuine wood discounts still apply to Parlor', minor: ['B013_CarpentersParlor'], occupations: ['C088_CarpentersApprentice'], prices: [{ reed: 2 }] },
    { name: 'Stonecutter discounts the selected Carpenter price', occupations: ['B126_Carpenter', 'A143_Stonecutter'], material: 'stone', prices: [{ stone: 2, reed: 2 }] },
    { name: 'Bricklayer discounts every clay room', occupations: ['C122_Bricklayer'], material: 'clay', count: 2, prices: [{ clay: 6, reed: 4 }] },
    { name: 'Bricklayer discounts each Carpenter room', occupations: ['B126_Carpenter', 'C122_Bricklayer'], material: 'clay', count: 2, prices: [{ clay: 2, reed: 4 }] },
  ]

  it.each(cases)('$name', scenario => {
    const session = prepare(scenario)
    const count = scenario.count ?? 1
    const ownerIndex = 0
    const before = session.getState()
    const beforeResources = { ...before.state.players[0]!.resources }
    const beforeScore = before.scores[ownerIndex]!.total
    const beforeLogs = before.state.log.length
    open(session)
    let response = session.commitSelectionChoice(0, { rooms: positions.slice(0, count) })
    expect(response.ok, response.error).toBe(true)
    const paymentOptions = options(response).filter(option => option.effectPreview?.kind === 'payment')
    const quoted = paymentOptions.map(option => {
      if (option.effectPreview?.kind !== 'payment') throw new Error('Expected payment preview')
      return option.effectPreview.resourcesPaid
    })
    if (paymentOptions.length > 0) response = session.resolveChoice(0, paymentOptions[0]!.value)
    expect(response.ok, response.error).toBe(true)
    const paid = Object.fromEntries(Object.entries(beforeResources).map(([key, value]) => [key, value - response.state.players[0]!.resources[key as keyof Resource]]))
    expect(priceKeys(quoted.length > 0 ? quoted : [paid])).toEqual(priceKeys(scenario.prices))
    expect(response.state.players[ownerIndex]!.rooms).toBe(2 + count)
    expect(response.state.players[ownerIndex]!.roomTiles).toEqual(expect.arrayContaining(positions.slice(0, count)))
    expect(response.state.events).toContainEqual(expect.objectContaining({ type: 'resource.paid', actorPlayerId: 'p1', resources: normalized(paid) }))
    expect(response.state.events).toContainEqual(expect.objectContaining({ type: 'farm.roomBuilt', actorPlayerId: 'p1', targetPlayerId: 'p1' }))
    expect(response.state.log.length).toBeGreaterThan(beforeLogs)
    const housePoints = scenario.material === 'stone' ? 2 : scenario.material === 'clay' ? 1 : 0
    expect(response.scores[ownerIndex]!.total).toBe(beforeScore + count * (1 + housePoints))
    response = finish(session, response)
    expect(response.interaction).toMatchObject({ stateId: 'wait', request: { kind: 'confirm-next-player', nextPlayerIndex: 1 } })
    expect(confirmNext(session, response).state.currentPlayerIndex).toBe(1)
  })

  it('does not admit a room with only the reeds when both fixed prices are present', () => {
    const session = prepare(cases[0]!, { reed: 2 })
    const response = session.takeAction(0, 'farm-expansion')
    expect(response.ok).toBe(false)
    expect(response.state.players[0]!).toMatchObject({ rooms: 2, resources: { wood: 0, reed: 2 } })
    expect(response.state.events.some(event => event.type === 'farm.roomBuilt')).toBe(false)
  })

  it('rejects an unaffordable two-room selection and permits a one-room retry', () => {
    const session = prepare(cases[0]!, { wood: 3, reed: 4 })
    open(session)
    assertRejectedUnchanged(session, () => session.commitSelectionChoice(0, { rooms: positions }))
    const response = session.commitSelectionChoice(0, { rooms: positions.slice(0, 1) })
    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!).toMatchObject({ rooms: 3, resources: { wood: 1, reed: 2 } })
  })

  it.each([
    { round: 5, prices: [{ wood: 5, reed: 1 }] },
    { round: 6, prices: [{ wood: 4, reed: 1 }] },
    { round: 7, prices: [{ wood: 4, reed: 1 }] },
    { round: 8, prices: [{ wood: 3, reed: 1 }] },
  ])('keeps Extender prices at round $round', scenario => {
    const session = prepare({ ...scenario, occupations: ['C128_WoodenHutExtender'] }, scenario.prices[0])
    open(session)
    const response = session.commitSelectionChoice(0, { rooms: positions.slice(0, 1) })
    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.resources).toMatchObject({ wood: 0, reed: 0 })
  })
})
