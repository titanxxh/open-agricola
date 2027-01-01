import assert from 'node:assert/strict'
import { afterEach, describe, expect, it } from 'vitest'
import type { GameState, PlayerState, Resource } from '../../shared/contract/types'
import { rehydrateState, serializeSessionSnapshot } from '../../shared/session/serialization'
import { positionKey } from '../../shared/domain/farm'
import type { InitialStateOptions } from '../../shared/session/state-bootstrap'
import { GameSession, type SessionResponse } from '../game/authoritative-session'
import { confirmPlayerSwitch } from './_helpers/pending-confirms'
import { getChoiceOptions } from './_helpers/session-assertions'
import { createWorkSession, revealRoundSpaces } from './_helpers/session-fixtures'

const CONSERVATOR = 'A087_Conservator'
const FRAME_BUILDER = 'A123_FrameBuilder'
const MASTER_BUILDER = 'D87-master-builder-anytime'
const SALE = 'D159-reed-seller-anytime'
const MONK = 'CFL034_FranciscanMonk'
const DRAW = `${MONK}-exchange`
const DOCKWORKER = 'H125_Dockworker'
const FARM_LAWYER = 'CFL047_FarmLawyer'
const TARGET_MENU = 'ui.interactionChooseRenovationTarget'
const BRANCH_MENU = 'ui.interactionGrainUtilizationChoice'

const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const stock = (player: PlayerState, goods: Partial<Resource>) =>
  Object.assign(player.resources, { wood: 0, clay: 0, reed: 0, stone: 0, grain: 0, vegetable: 0, food: 0 }, goods)
const setup = (options: InitialStateOptions, configure: (state: GameState, owner: PlayerState) => void) => {
  const session = createWorkSession({ options, configure: state => {
    state.round = 10
    revealRoundSpaces(state, 'house-redevelopment')
    configure(state, state.players[0]!)
  } })
  sessions.push(session)
  return session
}
const ok = (response: SessionResponse) => {
  expect(response.ok, response.error).toBe(true)
  return response
}
const waiting = ({ interaction }: SessionResponse) => {
  assert.ok(interaction.stateId === 'wait')
  return interaction
}
const enabled = (response: SessionResponse) => getChoiceOptions(response).filter(option => !option.disabled).map(option => option.value)
const reachSeat = (session: GameSession, response: SessionResponse) => {
  for (let step = 0; step < 4 && waiting(response).request.kind === 'confirm-player-switch'; step++) response = ok(confirmPlayerSwitch(session))
  return response
}
const answer = (session: GameSession, playerIndex: number, value: string) => {
  const prompt = reachSeat(session, session.getState())
  expect(waiting(prompt).playerIndex).toBe(playerIndex)
  return ok(session.resolveChoice(playerIndex, value))
}
const ownGoods = (state: GameState) => state.players.map(player => ({ ...player.resources }))
const trade = (session: GameSession, label?: string) => {
  const recipe = getChoiceOptions(session.takeAnytimeAction(0, 'exchange')).find(option => label === undefined || option.labelKey === label)
  return ok(session.resolveChoice(0, recipe!.value.replace(/^trade:(\d+):\d+$/, 'bulk:$1=1')))
}

describe('an opponent answers while an anytime action interrupts an open prompt', () => {
  const builderSession = (configure: (owner: PlayerState) => void, options: InitialStateOptions = {}) =>
    setup({ playerCount: 3, ...options }, (state, owner) => {
      owner.roomTiles.push({ row: 0, col: 0 }, { row: 0, col: 1 }, { row: 1, col: 1 })
      owner.rooms = 5
      owner.occupationPlayed = ['D087_MasterBuilder']
      state.players[1]!.occupationPlayed = ['D128_BuildingTycoon']
      stock(state.players[1]!, { wood: 5, reed: 2, food: 1 })
      configure(owner)
    })
  const roomSession = (clay: number) => {
    const session = builderSession(owner => {
      owner.occupationPlayed.push(CONSERVATOR)
      stock(owner, { clay, stone: 5, reed: 1 })
    })
    const menu = ok(session.takeAction(0, 'house-redevelopment'))
    expect(waiting(menu).promptKey).toBe(TARGET_MENU)
    expect(enabled(menu)).toEqual(['clay', 'stone'])
    ok(session.takeAnytimeAction(0, MASTER_BUILDER))
    return session
  }

  it('returns to the room choice when the sixth room leaves the renovation unpayable', () => {
    const session = roomSession(5)
    const before = ownGoods(session.state)
    const room = { rooms: [{ row: 2, col: 1 }] }
    const handoff = ok(session.commitSelectionChoice(0, room))
    expect(waiting(handoff)).toMatchObject({ playerIndex: 0, promptKey: 'ui.confirmPlayerSwitchUnpayable' })

    const back = answer(session, 1, '__skip__')
    expect(waiting(back)).toMatchObject({ playerIndex: 0, promptKey: 'ui.interactionRoomSelect' })
    expect(back.state.players[0]!.roomTiles).toHaveLength(5)
    expect(ownGoods(back.state)).toEqual(before)
    expect(session.commitSelectionChoice(0, room).ok).toBe(false)

    const menu = ok(session.undoStep(0))
    expect(waiting(menu).promptKey).toBe(TARGET_MENU)
    expect(enabled(menu)).toEqual(['clay', 'stone'])
    expect(ok(session.resolveChoice(0, 'clay')).state.players[0]!.houseType).toBe('clay')
  })

  it.each([
    {
      open: 'farmland', promptKey: 'ui.interactionPlowSelect',
      payload: { tile: { row: 2, col: 1 } }, options: {},
    },
    {
      open: 'M064_FamilyBurialPlot', promptKey: 'ui.interactionSelection',
      payload: { positions: [positionKey({ row: 2, col: 1 })] },
      options: { enableFarmersOfTheMoor: true, allowIncompleteFarmersOfTheMoorMinorDeal: true },
    },
  ])('returns to the room choice when the sixth room takes the last space for $open', ({ open, promptKey, payload, options }) => {
    const session = builderSession(owner => {
      owner.houseType = 'stone'
      owner.farmTerrain = []
      owner.fields = [0, 1, 2].flatMap(row => [0, 1, 2, 3, 4].map(col => ({ row, col, stacks: [] })))
        .filter(field => positionKey(field) !== positionKey({ row: 2, col: 1 }) &&
          !owner.roomTiles.some(tile => positionKey(tile) === positionKey(field)))
      owner.minorHand = ['M064_FamilyBurialPlot']
      stock(owner, { stone: 1 })
    }, options)
    let prompt = ok(session.takeAction(0, open === 'farmland' ? open : 'meeting-place'))
    for (let step = 0; step < 2 && open !== 'farmland'; step++) prompt = ok(session.resolveChoice(0, enabled(prompt)[0]!))
    expect(waiting(prompt).promptKey).toBe(promptKey)

    ok(session.takeAnytimeAction(0, MASTER_BUILDER))
    const handoff = ok(session.commitSelectionChoice(0, { rooms: [{ row: 2, col: 1 }] }))
    expect(waiting(handoff).promptKey).toBe('ui.confirmPlayerSwitchUnpayable')
    const back = answer(session, 1, '__skip__')
    expect(waiting(back)).toMatchObject({ playerIndex: 0, promptKey: 'ui.interactionRoomSelect' })
    expect(waiting(ok(session.undoStep(0))).promptKey).toBe(promptKey)
    ok(session.commitSelectionChoice(0, payload))
  })

  it('keeps the room and the opponent answer when the renovation stays payable', () => {
    const session = roomSession(6)
    const handoff = ok(session.commitSelectionChoice(0, { rooms: [{ row: 2, col: 1 }] }))
    expect(waiting(handoff).promptKey).toBe('ui.confirmPlayerSwitch')
    const offer = reachSeat(session, handoff)
    expect(waiting(offer)).toMatchObject({ playerIndex: 1 })
    expect(waiting(offer).allowedCommands).toContain('takeAnytimeAction')

    const back = reachSeat(session, answer(session, 1, '__skip__'))
    expect(waiting(back)).toMatchObject({ playerIndex: 0, promptKey: TARGET_MENU })
    expect(back.state.players[0]!.roomTiles).toHaveLength(6)
    expect(enabled(back)).toEqual(['clay'])
    const renovated = ok(session.resolveChoice(0, 'clay')).state.players[0]!
    expect(renovated).toMatchObject({ houseType: 'clay', resources: { clay: 0, reed: 0 } })
  })
})

describe('D159_ReedSeller sells the reed an open prompt needs', () => {
  const saleSession = (configure: (owner: PlayerState, state: GameState) => void, playerCount: 4 | 2 = 4) => setup({ playerCount }, (state, owner) => {
    state.players.slice(1).forEach(player => stock(player, { food: 5 }))
    configure(owner, state)
    owner.occupationPlayed = [...owner.occupationPlayed, 'D159_ReedSeller']
  })
  const sell = (session: GameSession, answers: string[], warning = 'ui.confirmPlayerSwitchUnpayable') => {
    expect(waiting(ok(session.takeAnytimeAction(0, SALE))).promptKey).toBe(warning)
    return answers.map((value, index) => answer(session, index + 1, value)).at(-1)!
  }

  it.each(['buy', 'decline'])('returns to the menu before the sale when the last buyer answers %s', last => {
    const session = saleSession(owner => { owner.occupationPlayed = [CONSERVATOR]; stock(owner, { clay: 2, stone: 2, reed: 1 }) })
    ok(session.takeAction(0, 'house-redevelopment'))
    const before = ownGoods(session.state)
    const back = sell(session, ['decline', 'decline', last])
    expect(waiting(back)).toMatchObject({ playerIndex: 0, promptKey: TARGET_MENU })
    expect(enabled(back)).toEqual(['clay', 'stone'])
    expect(ownGoods(back.state)).toEqual(before)
    expect(back.state.players[0]!.cardStates.D159_ReedSeller?.extraData?.sale).toBeUndefined()
    expect(waiting(back).allowedCommands).toEqual(expect.arrayContaining(['undoStep', 'undoAction']))
    expect(session.takeAnytimeAction(0, SALE).ok).toBe(false)
    expect(ok(session.resolveChoice(0, 'stone')).state.players[0]!.houseType).toBe('stone')
  })

  it('returns to the menu when the seller chooses between two buyers', () => {
    const session = saleSession(owner => { owner.occupationPlayed = [CONSERVATOR]; stock(owner, { clay: 2, stone: 2, reed: 1 }) })
    ok(session.takeAction(0, 'house-redevelopment'))
    const choose = reachSeat(session, sell(session, ['buy', 'buy', 'decline']))
    expect(waiting(choose)).toMatchObject({ playerIndex: 0, promptKey: 'ui.cards.D159_ReedSeller.chooseBuyer' })
    const back = ok(session.resolveChoice(0, enabled(choose)[0]!))
    expect(waiting(back).promptKey).toBe(TARGET_MENU)
    expect(enabled(back)).toEqual(['clay', 'stone'])
    expect(back.state.players[0]!.resources).toMatchObject({ reed: 1, food: 0 })
  })

  it('completes the sale when another reed still pays for the renovation', () => {
    const session = saleSession(owner => { owner.occupationPlayed = [CONSERVATOR]; stock(owner, { clay: 2, stone: 2, reed: 2 }) })
    ok(session.takeAction(0, 'house-redevelopment'))
    const back = reachSeat(session, sell(session, ['decline', 'decline', 'buy'], 'ui.confirmPlayerSwitch'))
    expect(waiting(back)).toMatchObject({ playerIndex: 0, promptKey: TARGET_MENU })
    expect(back.state.players[0]!.resources).toMatchObject({ reed: 1, food: 2 })
    expect(enabled(back)).toEqual(['clay', 'stone'])
    expect(waiting(back).allowedCommands).not.toContain('undoStep')
    expect(ok(session.resolveChoice(0, 'clay')).state.players[0]!.houseType).toBe('clay')
  })

  it.each([[1, false], [2, true]])('with %i reed in supply, a buyer may draw a card during the sale: %s', (reed, allowed) => {
    const session = saleSession((owner, state) => {
      owner.occupationPlayed = [CONSERVATOR]
      stock(owner, { clay: 2, stone: 2, reed })
      state.players[1]!.occupationPlayed = [MONK]
      state.players[1]!.minorHand = ['A016_RammedClay', 'C004_WritingBoards']
      state.ordinaryCardDecks.occupation = ['A119_FirewoodCollector', 'A131_CraftTeacher']
    })
    ok(session.takeAction(0, 'house-redevelopment'))
    ok(session.takeAnytimeAction(0, SALE))
    reachSeat(session, session.getState())
    ok(session.takeAnytimeAction(1, DRAW))
    const drawn = session.resolveChoice(1, 'C004_WritingBoards')
    expect(drawn).toMatchObject(allowed ? { ok: true } : { ok: false, error: 'protectedObservationRejected' })
    expect(drawn.state.ordinaryCardDecks.occupation).toHaveLength(allowed ? 1 : 2)
    if (!allowed) ok(session.undoStep(1))

    const back = reachSeat(session, ['decline', 'decline', 'decline'].map((value, index) => answer(session, index + 1, value)).at(-1)!)
    expect(waiting(back)).toMatchObject({ playerIndex: 0, promptKey: TARGET_MENU })
    expect(back.state.players[0]!.resources).toMatchObject({ reed: 1, food: allowed ? 3 : 0 })
    expect(ok(session.resolveChoice(0, 'stone')).state.players[0]!.houseType).toBe('stone')
  })

  it('accepts a payment that F082_VillageSchool completes with a discard after a buyer drew a card', () => {
    const session = saleSession((owner, state) => {
      owner.minorPlayed = ['F082_VillageSchool']
      owner.minorHand = ['A016_RammedClay', 'C013_WoodSlideHammer']
      stock(owner, { clay: 2, reed: 1 })
      state.players[1]!.occupationPlayed = [MONK]
      state.players[1]!.minorHand = ['C004_WritingBoards', 'C013_WoodSlideHammer']
      state.ordinaryCardDecks.occupation = ['A119_FirewoodCollector', 'A131_CraftTeacher']
    })
    expect(waiting(ok(session.takeAction(0, 'house-redevelopment'))).promptKey).toBe('prompt.selectPayment')
    ok(session.takeAnytimeAction(0, SALE))
    reachSeat(session, session.getState())
    ok(session.takeAnytimeAction(1, DRAW))
    ok(session.resolveChoice(1, 'C004_WritingBoards'))
    for (const seat of [1, 2, 3]) answer(session, seat, 'decline')
    const payment = reachSeat(session, session.getState())
    expect(waiting(payment)).toMatchObject({ playerIndex: 0, promptKey: 'prompt.selectPayment' })
    expect(payment.state.players[0]!.resources).toMatchObject({ clay: 2, reed: 0 })
    expect(enabled(payment)).toHaveLength(1)
    const discard = ok(session.resolveChoice(0, enabled(payment)[0]!))
    expect(waiting(discard)).toMatchObject({ playerIndex: 0, sourceCard: 'F082_VillageSchool' })
    const renovated = ok(session.resolveChoice(0, 'min:A016_RammedClay')).state.players[0]!
    expect(renovated).toMatchObject({ houseType: 'clay', resources: { clay: 0, reed: 0 }, minorHand: ['C013_WoodSlideHammer'] })
  })

  it('accepts the chosen buyer after the seller drew a card at an open bake prompt', () => {
    const session = saleSession((owner, state) => {
      revealRoundSpaces(state, 'grain-utilization')
      owner.occupationPlayed = [MONK]
      owner.improvements = ['Major_Fireplace1']
      owner.minorHand = ['A016_RammedClay', 'C004_WritingBoards']
      owner.fields = [{ row: 0, col: 1, stacks: [] }]
      stock(owner, { grain: 1, reed: 1 })
      state.ordinaryCardDecks.occupation = ['A119_FirewoodCollector', 'A131_CraftTeacher']
    })
    const menu = ok(session.takeAction(0, 'grain-utilization'))
    expect(waiting(menu).promptKey).toBe(BRANCH_MENU)
    expect(waiting(ok(session.resolveChoice(0, enabled(menu)[1]!))).promptKey).toBe('ui.interactionBakeBreadChoice')
    const choose = reachSeat(session, sell(session, ['buy', 'buy', 'decline'], 'ui.confirmPlayerSwitch'))
    ok(session.takeAnytimeAction(0, DRAW))
    ok(session.resolveChoice(0, 'C004_WritingBoards'))
    const sold = ok(session.resolveChoice(0, enabled(choose)[0]!))
    expect(waiting(sold).request.kind).toBe('confirm-next-player')
    expect(sold.state.players[0]!.resources).toMatchObject({ grain: 0, reed: 0, food: 4 })
  })

  it('returns to the room prompt although its tiles stay selectable', () => {
    const session = saleSession(owner => stock(owner, { wood: 5, reed: 2 }))
    ok(session.takeAction(0, 'farm-expansion'))
    expect(waiting(ok(session.resolveChoice(0, 'seq-construct-1'))).promptKey).toBe('ui.interactionRoomSelect')
    const back = sell(session, ['decline', 'decline', 'decline'])
    expect(waiting(back)).toMatchObject({ playerIndex: 0, promptKey: 'ui.interactionRoomSelect' })
    expect(ok(session.commitSelectionChoice(0, { rooms: [{ row: 0, col: 0 }] })).state.players[0]!.roomTiles).toHaveLength(3)
  })

  it('returns to a renovation payment', () => {
    const session = saleSession(owner => { owner.occupationPlayed = [FRAME_BUILDER]; stock(owner, { wood: 1, clay: 2, reed: 1 }) })
    const payment = ok(session.takeAction(0, 'house-redevelopment'))
    expect(waiting(payment).promptKey).toBe('prompt.selectPayment')
    const back = sell(session, ['decline', 'decline', 'decline'])
    expect(waiting(back)).toMatchObject({ playerIndex: 0, promptKey: 'prompt.selectPayment' })
    expect(enabled(back)).toEqual(enabled(payment))
    expect(ok(session.resolveChoice(0, enabled(back)[0]!)).state.players[0]!.houseType).toBe('clay')
  })

  it('returns to the menu before the sale when the seller trades the last answer away while choosing a buyer', () => {
    const session = saleSession(owner => { owner.occupationPlayed = [CONSERVATOR, DOCKWORKER]; stock(owner, { clay: 2, stone: 2, reed: 2 }) })
    ok(session.takeAction(0, 'house-redevelopment'))
    const before = ownGoods(session.state)
    const choose = reachSeat(session, sell(session, ['buy', 'buy', 'decline'], 'ui.confirmPlayerSwitch'))
    trade(session, 'clay → 1 stone')
    trade(session, 'stone → 1 clay')
    const back = ok(session.resolveChoice(0, enabled(choose)[0]!))
    expect(waiting(back)).toMatchObject({ playerIndex: 0, promptKey: TARGET_MENU })
    expect(enabled(back)).toEqual(['clay', 'stone'])
    expect(ownGoods(back.state)).toEqual(before)
  })

  describe('at a branch menu', () => {
    const branchSession = () => {
      const session = saleSession((owner, state) => {
        revealRoundSpaces(state, 'grain-utilization')
        owner.improvements = ['Major_Fireplace1']
        owner.fields = [{ row: 0, col: 1, stacks: [] }]
        stock(owner, { grain: 2, reed: 1 })
      })
      expect(waiting(ok(session.takeAction(0, 'grain-utilization'))).promptKey).toBe(BRANCH_MENU)
      return session
    }

    it.each(['buy', 'decline'])('returns to the menu before the sale when the last buyer answers %s', last => {
      const session = branchSession()
      trade(session)
      trade(session)
      const before = ownGoods(session.state)
      const back = sell(session, ['decline', 'decline', last])
      expect(waiting(back)).toMatchObject({ playerIndex: 0, promptKey: BRANCH_MENU })
      expect(ownGoods(back.state)).toEqual(before)
      for (let step = 0; step < 4; step++) ok(session.undoStep(0))
      const [sow] = enabled(session.getState())
      expect(waiting(ok(session.resolveChoice(0, sow!))).promptKey).toBe('ui.interactionSowSelect')
    })

    it('completes the sale while one branch can still start', () => {
      const session = branchSession()
      trade(session)
      const back = reachSeat(session, sell(session, ['decline', 'decline', 'decline'], 'ui.confirmPlayerSwitch'))
      expect(waiting(back)).toMatchObject({ playerIndex: 0, promptKey: BRANCH_MENU })
      expect(back.state.players[0]!.resources).toMatchObject({ reed: 0, food: 4 })
      expect(waiting(back).allowedCommands).toContain('takeAnytimeAction')
      expect(waiting(back).allowedCommands).not.toContain('undoStep')
    })
  })

  describe('at the window before an unpayable step restored from a legacy branch menu', () => {
    const windowSession = (occupations: string[] = []) => {
      const session = saleSession(owner => {
        owner.occupationPlayed = [DOCKWORKER, ...occupations]
        owner.cardStates.A102_Grocer = { stack: ['reed', 'grain', 'wood'] }
        stock(owner, { wood: 7, reed: 2 })
      })
      ok(session.takeAction(0, 'farm-expansion'))
      const legacyMenu = session.createSessionPrivateCursor()
      expect(enabled(trade(session, 'wood → 1 clay'))).not.toContain('seq-construct-1')
      session.restoreSessionPrivateCursor(legacyMenu)
      expect(waiting(ok(session.resolveChoice(0, 'seq-construct-1'))).promptKey).toBe('ui.interactionBeforeAnytime')
      return session
    }

    it('returns to the window before the sale when the step still cannot be paid', () => {
      const session = windowSession()
      const before = ownGoods(session.state)
      const back = reachSeat(session, sell(session, ['decline', 'decline', 'decline']))
      expect(waiting(back)).toMatchObject({ playerIndex: 0, promptKey: 'ui.interactionBeforeAnytime' })
      expect(back.state.players[0]!.resources).toMatchObject({ wood: 4, reed: 1, food: 3 })

      const restored = ok(session.resolveChoice(0, 'continue'))
      expect(waiting(restored).promptKey).toBe('ui.interactionBeforeAnytime')
      expect(ownGoods(restored.state)).toEqual(before)
      expect(ok(session.undoAction(0)).interaction.stateId).toBe('idle')
    })

    it('lets the seller buy the missing goods with the proceeds', () => {
      const session = windowSession(['A102_Grocer'])
      reachSeat(session, sell(session, ['decline', 'decline', 'decline']))
      for (let purchase = 0; purchase < 3; purchase++) ok(session.takeAnytimeAction(0, 'A102-grocer-anytime'))
      expect(session.state.players[0]!.resources).toMatchObject({ wood: 5, reed: 2, food: 0 })
      expect(waiting(ok(session.resolveChoice(0, 'continue'))).promptKey).toBe('ui.interactionRoomSelect')
      expect(ok(session.commitSelectionChoice(0, { rooms: [{ row: 0, col: 0 }] })).state.players[0]!.roomTiles).toHaveLength(3)
    })
  })

  it('keeps the recovery across a room restart', () => {
    const first = saleSession(owner => { owner.occupationPlayed = [CONSERVATOR]; stock(owner, { clay: 2, stone: 2, reed: 1 }) }, 2)
    ok(first.takeAction(0, 'house-redevelopment'))
    ok(first.takeAnytimeAction(0, SALE))
    reachSeat(first, first.getState())
    const session = new GameSession(rehydrateState(JSON.parse(JSON.stringify(serializeSessionSnapshot(first.state, first)))))
    sessions.push(session)
    const back = answer(session, 1, 'buy')
    expect(waiting(back)).toMatchObject({ playerIndex: 0, promptKey: TARGET_MENU })
    expect(enabled(back)).toEqual(['clay', 'stone'])
    expect(waiting(back).allowedCommands).toContain('undoStep')
  })
})

describe('CFL034_FranciscanMonk draws while an open prompt waits', () => {
  it('refuses the draw when the prompt has no answer left and keeps undo', () => {
    const session = setup({}, (state, owner) => {
      owner.occupationPlayed = [CONSERVATOR, DOCKWORKER, MONK]
      owner.minorHand = ['A016_RammedClay', 'C004_WritingBoards']
      stock(owner, { clay: 2, stone: 2, reed: 1 })
      state.ordinaryCardDecks.occupation = ['A119_FirewoodCollector', 'A131_CraftTeacher']
    })
    ok(session.takeAction(0, 'house-redevelopment'))
    trade(session, 'clay → 1 stone')
    expect(enabled(trade(session, 'stone → 1 clay'))).toEqual([])
    const decks = structuredClone(ok(session.takeAnytimeAction(0, DRAW)).state.ordinaryCardDecks)
    const refused = session.resolveChoice(0, 'C004_WritingBoards')
    expect(refused).toMatchObject({ ok: false, error: 'protectedObservationRejected' })
    expect(refused.state.ordinaryCardDecks).toEqual(decks)
    expect(refused.state.players[0]!.minorHand).toContain('C004_WritingBoards')
    ok(session.undoStep(0))
    ok(session.undoStep(0))
    expect(enabled(session.getState())).not.toEqual([])
  })

  it('returns to before a sale made during the draw and reveals no card', () => {
    const session = setup({ playerCount: 4 }, (state, owner) => {
      state.players.slice(1).forEach(player => stock(player, { food: 5 }))
      owner.occupationPlayed = [CONSERVATOR, DOCKWORKER, MONK, 'D159_ReedSeller']
      owner.minorHand = ['A016_RammedClay', 'C004_WritingBoards']
      stock(owner, { clay: 2, stone: 2, reed: 2 })
      state.ordinaryCardDecks.occupation = ['A119_FirewoodCollector', 'A131_CraftTeacher']
    })
    ok(session.takeAction(0, 'house-redevelopment'))
    const draw = ok(session.takeAnytimeAction(0, DRAW))
    const before = { goods: ownGoods(draw.state), decks: structuredClone(draw.state.ordinaryCardDecks) }
    ok(session.takeAnytimeAction(0, SALE))
    for (const seat of [1, 2, 3]) answer(session, seat, 'decline')
    expect(waiting(reachSeat(session, session.getState()))).toMatchObject({ playerIndex: 0, promptKey: waiting(draw).promptKey })
    trade(session, 'clay → 1 stone')
    trade(session, 'stone → 1 clay')
    const back = session.resolveChoice(0, 'C004_WritingBoards')
    expect(waiting(back)).toMatchObject({ playerIndex: 0, promptKey: waiting(draw).promptKey })
    expect({ goods: ownGoods(back.state), decks: back.state.ordinaryCardDecks }).toEqual(before)
    expect(back.state.players[0]!.minorHand).toContain('C004_WritingBoards')
    expect(back.privateEvents ?? []).toEqual([])
    expect(enabled(ok(session.resolveChoice(0, 'C004_WritingBoards')))).toEqual(['clay', 'stone'])
  })

  it.each([
    { open: 'bake', kind: 'choice', goods: { grain: 2 } },
    { open: 'B157_Salter', kind: 'resource-quantity-select', goods: { sheep: 1, boar: 1 } },
  ])('refuses the draw when the goods for the open $open prompt were cooked during it', ({ open, kind, goods }) => {
    const session = setup({}, (state, owner) => {
      revealRoundSpaces(state, 'grain-utilization')
      owner.occupationPlayed = ['B157_Salter', MONK]
      owner.improvements = ['Major_Fireplace1']
      owner.minorHand = ['A016_RammedClay', 'C004_WritingBoards']
      stock(owner, goods)
      if (open !== 'bake') {
        owner.stableTiles = [{ row: 0, col: 3 }, { row: 0, col: 4 }]
        owner.stableAnimals = { '0-3': { animalType: 'sheep', animalCount: 1 }, '0-4': { animalType: 'boar', animalCount: 1 } }
      }
    })
    const prompt = ok(open === 'bake' ? session.takeAction(0, 'grain-utilization') : session.takeAnytimeAction(0, 'B157-salter-anytime'))
    expect(waiting(prompt).request.kind).toBe(kind)
    ok(session.takeAnytimeAction(0, DRAW))
    trade(session)
    trade(session)
    expect(session.resolveChoice(0, 'C004_WritingBoards')).toMatchObject({ ok: false, error: 'protectedObservationRejected' })
    ok(session.undoStep(0))
    ok(session.undoStep(0))
    expect(waiting(ok(session.resolveChoice(0, 'C004_WritingBoards'))).request.kind).toBe(kind)
  })

  it.each([[1, ['continue']], [2, ['p2', 'p3']]])('with %i occupations in the deck, a draw leaves the CFL047_FarmLawyer menu with %j', (deck, answers) => {
    const session = setup({ playerCount: 3 }, (state, owner) => {
      state.players.slice(1).forEach(player => stock(player, { food: 4 }))
      owner.occupationPlayed = [MONK]
      owner.occupationHand = [FARM_LAWYER, '__test_placeholder__']
      owner.minorHand = ['A016_RammedClay', 'C004_WritingBoards']
      stock(owner, { food: 1 })
      state.ordinaryCardDecks.occupation = ['A119_FirewoodCollector', 'A131_CraftTeacher'].slice(0, deck)
    })
    const menu = ok(session.takeAction(0, 'lessons'))
    const lawyer = waiting(menu).promptKey === 'ui.interactionFlowSelect' ? menu : ok(session.resolveChoice(0, FARM_LAWYER))
    expect(enabled(lawyer)).toEqual(['p2', 'p3'])
    ok(session.takeAnytimeAction(0, DRAW))
    expect(enabled(ok(session.resolveChoice(0, 'C004_WritingBoards')))).toEqual(answers)
    ok(session.resolveChoice(0, answers[0]!))
    expect(session.state.players[0]!.occupationPlayed.includes(FARM_LAWYER)).toBe(deck === 1)
  })
})

describe('CFL047_FarmLawyer loses every target to a sale', () => {
  const lawyerSession = () => {
    const session = setup({ playerCount: 4 }, (state, owner) => {
      owner.occupationPlayed = ['D159_ReedSeller']
      owner.occupationHand = [FARM_LAWYER]
      stock(owner, { food: 1, reed: 1 })
      state.players.slice(1).forEach((player, index) => stock(player, { food: [1, 1, 2][index]! }))
      state.players[1]!.occupationPlayed = [MONK]
      state.players[1]!.minorHand = ['A016_RammedClay', 'C004_WritingBoards']
      state.ordinaryCardDecks.occupation = ['A119_FirewoodCollector', 'A131_CraftTeacher']
    })
    expect(enabled(ok(session.takeAction(0, 'lessons')))).toEqual(['p2', 'p3', 'p4'])
    ok(session.takeAnytimeAction(0, SALE))
    reachSeat(session, session.getState())
    return session
  }
  const restart = (session: GameSession) => {
    const restored = new GameSession(rehydrateState(JSON.parse(JSON.stringify(serializeSessionSnapshot(session.state, session)))))
    sessions.push(restored)
    return restored
  }

  it.each([['decline', 3], ['buy', 2]] as const)('accepts %s from the last buyer after another buyer drew a card', (last, food) => {
    const selling = lawyerSession()
    ok(selling.takeAnytimeAction(1, DRAW))
    ok(selling.resolveChoice(1, 'C004_WritingBoards'))
    const sold = restart(selling)
    for (const [index, value] of ['decline', 'decline', last].entries()) answer(sold, index + 1, value)
    reachSeat(sold, sold.getState())
    const session = restart(sold)
    const menu = session.getState()
    expect(waiting(menu)).toMatchObject({ playerIndex: 0, promptKey: 'ui.interactionFlowSelect' })
    expect(menu.state.players[0]!.resources).toMatchObject({ food, reed: 0 })
    expect(enabled(menu)).toEqual(['continue'])
    expect(session.resolveChoice(0, 'p4').ok).toBe(false)
    const { players } = ok(session.resolveChoice(0, 'continue')).state
    expect(players[0]).toMatchObject({ occupationPlayed: ['D159_ReedSeller', FARM_LAWYER], resources: { food } })
  })

  it('offers the player who has more food again once the seller discards some', () => {
    const session = lawyerSession()
    for (const [index, value] of ['decline', 'decline', 'decline'].entries()) answer(session, index + 1, value)
    expect(enabled(reachSeat(session, session.getState()))).toEqual(['continue'])
    ok(session.takeAnytimeAction(0, 'discard-goods'))
    const menu = ok(session.commitSelectionChoice(0, { resourceCounts: { food: 2 } }))
    expect(getChoiceOptions(menu).map(option => option.value)).toEqual(['p2', 'p3', 'p4'])
    expect(enabled(menu)).toEqual(['p4'])
    expect(session.resolveChoice(0, 'continue').ok).toBe(false)
    const { players } = ok(session.resolveChoice(0, 'p4')).state
    expect(players[0]!.resources.food).toBe(2)
    expect(players[3]!.occupationHand).toContain(FARM_LAWYER)
  })
})
