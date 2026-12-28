import assert from 'node:assert/strict'
import { afterEach, describe, expect, it } from 'vitest'
import { GameSession, type SessionResponse } from '../game/authoritative-session'
import { PostgresRoomPersistence } from '../game/persistence/postgres-adapter'
import { rehydrateState, serializeSessionSnapshot } from '../../shared/session/serialization'
import { createTestDatabase } from './_helpers/postgres'
import { setFencesForTest } from '../../shared/cards/__tests__/__fixtures__/fence'
import { E167_DairyCrier_impl } from '../../shared/cards/E/E167_DairyCrier'
import { emptyResources } from '../../shared/contract/state-constants'
import { createWorkSession, forkSession, loadTestCardImpls } from './_helpers/session-fixtures'
import { assertRejectedUnchanged, getChoiceOptions } from './_helpers/session-assertions'
import { confirmPlayerSwitch } from './_helpers/pending-confirms'
import { order } from './_helpers/audit/ae-negative-33-native'

const teachers = 'C028_TeachersDesk'
const writing = 'D028_WritingDesk'
const crier = 'E167_DairyCrier'
const artist = 'A158_CulinaryArtist'
const packaging = 'C140_PackagingArtist'
const freshman = 'A097_Freshman'
const rewardPrompt = 'ui.interactionDairyCrierChoice'
const sessions: GameSession[] = []
afterEach(() => {
  for (const session of sessions.splice(0)) session.dispose()
})

function setup(desk: typeof teachers | typeof writing, actor = 0) {
  const session = createWorkSession({
    seed: 4233,
    options: { playerCount: 4 },
    configure(state) {
      state.round = 8
      state.roundActionOrder = [...order]
      state.currentPlayerIndex = actor
      for (const player of state.players) player.resources = { ...emptyResources }
      const player = state.players[actor]!
      player.minorPlayed = [desk]
      player.occupationPlayed = ['A134_FullFarmer', 'A121_ClayPuncher']
      player.occupationHand = [crier, artist]
      player.resources.food = desk === teachers ? 1 : 2
      player.pastures = [{
        id: 'pasture', tiles: [{ row: 0, col: 2 }], animalType: null, animalCount: 0,
      }]
      setFencesForTest(player, 4)
    },
  })
  sessions.push(session)
  return session
}

function reload(session: GameSession) {
  const restored = forkSession(session)
  sessions.push(restored)
  return restored
}

function accept(session: GameSession, response: SessionResponse) {
  const choice = getChoiceOptions(response).find(option => option.value !== '__skip__' && !option.disabled)
  assert.ok(choice, response.error ?? 'expected an available option')
  assert.ok(response.interaction.stateId === 'wait')
  return session.resolveChoice(response.interaction.playerIndex, choice.value)
}

function playCrier(session: GameSession, space: string, actor = 0) {
  const occupation = accept(session, session.takeAction(actor, space))
  expect(getChoiceOptions(occupation).map(option => option.value)).toContain(crier)
  const played = session.resolveChoice(actor, crier)
  expect(played.ok, played.error).toBe(true)
  return played
}

type Reward = 'sheep' | 'food' | 'skip'

function rewardValue(response: SessionResponse, reward: Reward) {
  expect(response.interaction).toMatchObject({ promptKey: rewardPrompt })
  if (reward === 'skip') return '__skip__'
  const option = getChoiceOptions(response).find(({ effectPreview }) =>
    effectPreview && 'resourcesGained' in effectPreview && effectPreview.resourcesGained?.[reward] === 2,
  )
  assert.ok(option)
  return option.value
}

function finishRewards(session: GameSession, response: SessionResponse, actor = 0, reward: Reward = 'skip') {
  let current = response
  for (let seat = 0; seat < 4; seat++) {
    if (current.interaction.stateId === 'wait' && current.interaction.request.kind === 'confirm-player-switch') {
      current = confirmPlayerSwitch(session)
      expect(current.interaction.allowedCommands).not.toContain('undoStep')
    }
    expect(current.interaction).toMatchObject({ playerIndex: seat })
    current = session.resolveChoice(seat, rewardValue(current, seat === actor ? reward : 'food'))
    expect(current.ok, current.error).toBe(true)
  }
  return current
}

function houseAnimals(session: GameSession, response: SessionResponse) {
  const { interaction } = response
  assert.ok(interaction.stateId === 'wait' && interaction.request.kind === 'animal-reorg')
  const zones = structuredClone(interaction.request.zones)
  for (const zone of zones) {
    zone.animalCount = 0
    zone.animalType = null
  }
  const house = zones.find(zone => zone.zoneType === 'house')!
  house.animalType = 'cattle'
  house.animalCount = 1
  if (response.state.players[interaction.playerIndex]!.resources.sheep) {
    const pasture = zones.find(zone => zone.zoneType === 'pasture')!
    pasture.animalType = 'sheep'
    pasture.animalCount = 2
  }
  const result = session.resolveChoice(interaction.playerIndex, 'confirm', { zones })
  expect(result.ok, result.error).toBe(true)
  return result
}

function expectPaidOnce(session: GameSession, response: SessionResponse, actor = 0) {
  const result = response.interaction.stateId === 'wait' && response.interaction.request.kind === 'confirm-player-switch'
    ? confirmPlayerSwitch(session) : response
  expect(result.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
  expect(result.state.players[actor]!.occupationPlayed.slice(-2)).toEqual([crier, artist])
  expect(result.state.players.map(player => player.resources.food)).toEqual([0, 1, 2, 3].map(i => i === actor ? 0 : 2))
  expect(result.state.events.filter(event =>
    event.type === 'resource.moved' && event.sourceCardId === crier && event.to.kind === 'player',
  )).toHaveLength(5)
  expect(session.createSessionPrivateCursor().provisionalContinuationScopes).toEqual([])
}

describe('mandatory space after a before-space occupation (#2227)', () => {
  it.each([teachers, writing] as const)('warns only the owner and drops an unconfirmed handoff on undo for %s', desk => {
    const session = setup(desk)
    playCrier(session, desk === teachers ? 'house-redevelopment' : 'lessons-4')
    const handoff = session.resolveChoice(0, '__skip__')
    expect(handoff.interaction).toMatchObject({ playerIndex: 0, promptKey: 'ui.confirmPlayerSwitchUnpayable' })
    for (const viewer of [[], [session.state.players[1]!.id]]) {
      expect(session.buildSyncPayload(handoff, viewer).interaction).toMatchObject({ promptKey: 'ui.confirmPlayerSwitch' })
    }
    expect(session.undoStep().interaction).toMatchObject({ promptKey: rewardPrompt })
    expect(session.createSessionPrivateCursor().provisionalContinuationScopes).toEqual([])
  })

  it('lets the actor withdraw a payable handoff after a seat preference changes', () => {
    const session = setup(writing)
    const played = playCrier(session, 'lessons-4')
    const handoff = session.resolveChoice(0, rewardValue(played, 'food'))
    expect(handoff.interaction).toMatchObject({ promptKey: 'ui.confirmPlayerSwitch' })
    expect(session.createSessionPrivateCursor().provisionalContinuationScopes).toMatchObject([{ guarded: true }])
    const preferences = { autoResolveIndependentReactions: false }
    expect(session.setPlayerPreferences(1, preferences).ok).toBe(true)
    const undo = session.undoStep()
    expect(undo.ok, undo.error).toBe(true)
    expect(undo.state.players[1]!.preferences).toEqual(preferences)
    expect(undo.interaction).toMatchObject({ promptKey: rewardPrompt })
    expect(undo.state.players[0]!.resources.food).toBe(0)
    expect(session.createSessionPrivateCursor().provisionalContinuationScopes).toEqual([])
  })

  it('retires permission to restore an exhausted handoff once a new draw is published', () => {
    const session = setup(writing)
    const played = playCrier(session, 'lessons-4')
    session.resolveChoice(0, rewardValue(played, 'food'))
    confirmPlayerSwitch(session)
    expect(session.createSessionPrivateCursor().provisionalContinuationScopes)
      .toMatchObject([{ guarded: true, canRestoreOnExhaustion: true }])
    const drawn = session.devDrawCard(0, 'A001_Shelter')
    expect(drawn.ok, drawn.error).toBe(true)
    const restored = reload(session)
    expect(restored.state.players[0]!.minorHand).toContain('A001_Shelter')
    const [scope] = restored.createSessionPrivateCursor().provisionalContinuationScopes
    expect(scope?.guarded).toBe(true)
    expect(scope?.canRestoreOnExhaustion).toBe(false)
  })

  it('rolls back every failed renovation attempt and still permits undoing the placement', () => {
    const session = setup(teachers)
    let response = playCrier(session, 'house-redevelopment')
    const before = structuredClone(response.state.players)
    for (const reward of ['skip', 'sheep', 'food'] as const) {
      const choice = rewardValue(response, reward)
      const housing = finishRewards(session, response, 0, reward)
      expect(session.undoAction().ok).toBe(false)
      expect(session.undoStep().ok).toBe(false)
      response = houseAnimals(session, housing)
      expect(response.interaction).toMatchObject({ playerIndex: 0, promptKey: rewardPrompt })
      expect(response.state.players).toEqual(before)
      expect(response.state.events.filter(event => event.type === 'resource.moved' && event.sourceCardId === crier)).toEqual([])
      assertRejectedUnchanged(session, () => session.resolveChoice(0, choice))
    }
    assert.ok(response.interaction.stateId === 'wait')
    expect(response.interaction.rejectedCommandKeys).toHaveLength(3)
    expect(response.interaction.allowedCommands).toContain('undoAction')
    expect(response.hasActionStartSnapshot).toBe(true)
    const undo = session.undoAction()
    expect(undo.ok, undo.error).toBe(true)
    expect(undo.state.actionSpaces.find(space => space.id === 'house-redevelopment')!.takenBy).toEqual([])
    expect(session.takeAction(0, 'forest').ok).toBe(true)
  })

  it.each(['skip', 'sheep'] as const)('restores the %s attempt after reload, then pays for Lessons from food', reward => {
    const session = setup(writing)
    const played = playCrier(session, 'lessons-4')
    finishRewards(session, played, 0, reward)
    const restored = reload(session)
    const retry = houseAnimals(restored, restored.getState())
    expect(retry.interaction).toMatchObject({ playerIndex: 0, promptKey: rewardPrompt })
    expect(retry.state.players.map(player => player.resources)).toEqual([emptyResources, emptyResources, emptyResources, emptyResources])
    expect(retry.state.events.filter(event => event.type === 'continuation.restored' && event.reason === 'scopeRollback')).toHaveLength(1)
    const paid = finishRewards(restored, retry, 0, 'food')
    expectPaidOnce(restored, houseAnimals(restored, paid))
  })

  it.each([1, 2, 3])('can hand off on revealing a known occupation from seat %i and retry via placement undo', actor => {
    const session = setup(writing, actor)
    const handoff = playCrier(session, 'lessons-4', actor)
    expect(handoff.interaction).toMatchObject({ playerIndex: actor, promptKey: 'ui.confirmPlayerSwitchUnpayable' })
    const restored = reload(session)
    const housing = finishRewards(restored, restored.getState(), actor)
    const retry = houseAnimals(restored, housing)
    expect(retry.interaction).toMatchObject({ playerIndex: actor, promptKey: 'ui.interactionChooseOccupation' })
    expect(retry.state.players[actor]!.occupationHand).toContain(crier)
    expect(retry.state.players[actor]!.resources.food).toBe(2)
    assertRejectedUnchanged(restored, () => restored.resolveChoice(actor, crier))
    expect(restored.undoAction().ok).toBe(true)
    const again = playCrier(restored, 'lessons-4', actor)
    expectPaidOnce(restored, houseAnimals(restored, finishRewards(restored, again, actor, 'food')), actor)
  })

  it('restores a completed guard on seat four undo after a room save and refuses to undo its funding', async () => {
    const original = setup(writing, 3)
    const housing = finishRewards(original, playCrier(original, 'lessons-4', 3), 3, 'food')
    const [guard] = original.createSessionPrivateCursor().provisionalContinuationScopes
    expect(guard?.guarded).toBe(true)
    expectPaidOnce(original, houseAnimals(original, housing), 3)
    const db = await createTestDatabase()
    try {
      const persistence = new PostgresRoomPersistence(db)
      await persistence.save('lessons', serializeSessionSnapshot(original.state, original), {
        createdBy: null, maxPlayers: 4, customCardDbIds: [], status: 'playing', players: [],
      })
      const session = new GameSession(rehydrateState((await persistence.load('lessons'))!.serialized!))
      sessions.push(session)
      const undo = session.undoStep()
      expect(undo.interaction).toMatchObject({ playerIndex: 3, request: { kind: 'animal-reorg' } })
      expect(session.createSessionPrivateCursor().provisionalContinuationScopes)
        .toMatchObject([{ id: guard!.id, guarded: true }])
      const again = session.undoStep()
      expect(again).toMatchObject({ ok: false, error: 'commandRejected' })
      expect(again.interaction.allowedCommands).not.toContain('undoStep')
      expect(again.historyLength).toBe(0)
      expect(session.getState().historyLength).toBe(0)
      expect(again.state.players[3]!.resources.food).toBe(2)
      expectPaidOnce(session, houseAnimals(session, again), 3)
      expect(session.resolveChoice(3, 'confirm').ok).toBe(true)
      expect(session.createSessionPrivateCursor().undoContinuationScopes).toBeUndefined()
    } finally {
      await db.close()
    }
  })

  it('refuses a saved undo entry that references a missing continuation', () => {
    const session = setup(writing, 3)
    const placement = finishRewards(session, playCrier(session, 'lessons-4', 3), 3, 'food')
    expectPaidOnce(session, houseAnimals(session, placement), 3)
    const snapshot = JSON.parse(JSON.stringify(serializeSessionSnapshot(session.state, session)))
    delete snapshot.sessionCursor.undoContinuationScopes
    expect(() => new GameSession(rehydrateState(snapshot))).toThrow(/missing continuation scope/i)
  })

  it('rejects an unknown draw in the same command as the reveal and first handoff', () => {
    const session = setup(writing, 3)
    loadTestCardImpls(session, {
      [crier]: { effect: {
        id: crier,
        onBuy: (state, player) => {
          const rewards = E167_DairyCrier_impl.effect?.onBuy?.(state, player)
          assert.ok(rewards)
          return {
            type: 'seq',
            children: [{
              type: 'leaf', actionId: 'draw-ordinary-cards', sourceCard: crier,
              params: { cardType: 'minor', count: 1 }, actionContext: { cardType: 'minor', count: 1 },
            }, rewards],
          }
        },
      } },
    })
    accept(session, session.takeAction(3, 'lessons-4'))
    const before = structuredClone(session.state.players[3])
    const deck = [...session.state.ordinaryCardDecks.minor]
    const rejected = session.resolveChoice(3, crier)
    expect(rejected.ok).toBe(false)
    expect(rejected.state.players[3]).toEqual(before)
    expect(rejected.state.ordinaryCardDecks.minor).toEqual(deck)
    expect(rejected.error).toBe('protectedObservationRejected')
    expect(rejected.privateEvents).toBeUndefined()
    expect(session.getOutcomeRehearsalOffer(3)).toBeUndefined()
  })
})

describe('space continuations across other card effects', () => {
  it.each([1, 2])('keeps the original renovation across expansion, reload and seat four undo with %i stone', stone => {
    const session = setup(teachers, 3)
    const player = session.state.players[3]!
    player.minorPlayed.push('D014_HammerCrusher')
    player.houseType = 'clay'
    Object.assign(player.resources, { clay: 3, reed: 2, stone })
    session.loadState(session.state)

    const housing = finishRewards(session, playCrier(session, 'house-redevelopment', 3), 3)
    const [scope] = session.createSessionPrivateCursor().provisionalContinuationScopes
    assert.ok(scope)
    const build = houseAnimals(session, housing)
    expect(build.interaction).toMatchObject({ promptKey: 'ui.interactionHammerCrusherBuild' })
    const restored = reload(session)
    const undo = restored.undoStep()
    expect(undo.interaction).toMatchObject({ request: { kind: 'animal-reorg' } })
    expect(restored.createSessionPrivateCursor().provisionalContinuationScopes.map(entry => entry.id)).toEqual([scope.id])
    houseAnimals(restored, undo)
    const result = restored.resolveChoice(3, '__skip__')
    if (stone === 1) {
      expect(result.interaction).toMatchObject({ playerIndex: 3, promptKey: 'ui.interactionChooseOccupation' })
      expect(result.state.players[3]!.occupationHand).toContain(crier)
    } else {
      expect(result.state.players[3]!.houseType).toBe('stone')
    }
    expect(restored.createSessionPrivateCursor().provisionalContinuationScopes).toEqual([])
  })

  function openHammerCrusherPlan(resources: { stone: number; clay?: number; reed?: number; wood?: number }, minors: string[] = []) {
    const session = setup(teachers)
    const player = session.state.players[0]!
    player.minorPlayed.push('D014_HammerCrusher', ...minors)
    player.houseType = 'clay'
    Object.assign(player.resources, resources)
    session.state.players[1]!.occupationPlayed = ['D128_BuildingTycoon']
    Object.assign(session.state.players[1]!.resources, { wood: 5, reed: 2 })
    session.loadState(session.state)
    const housing = finishRewards(session, playCrier(session, 'house-redevelopment'))
    const [original] = session.createSessionPrivateCursor().provisionalContinuationScopes
    houseAnimals(session, housing)
    const build = confirmPlayerSwitch(session)
    expect(build.interaction).toMatchObject({ promptKey: 'ui.interactionHammerCrusherBuild' })
    const plan = accept(session, build).interaction
    assert.ok(plan.stateId === 'wait' && plan.request.kind === 'farm-select' && plan.request.farm.farmType === 'room')
    return { session, original, selectableTiles: plan.request.farm.selectableTiles }
  }

  function declineBuildingTycoon(session: GameSession) {
    expect(confirmPlayerSwitch(session).interaction).toMatchObject({ sourceCard: 'D128_BuildingTycoon' })
    let done = session.resolveChoice(1, '__skip__')
    if (done.interaction.stateId === 'wait' && done.interaction.request.kind === 'confirm-player-switch') {
      done = confirmPlayerSwitch(session)
    }
    expect(done.ok, done.error).toBe(true)
    expect(session.createSessionPrivateCursor().provisionalContinuationScopes).toEqual([])
    return done.state.players[0]!
  }

  it.each([
    { stone: 2, batch: false }, { stone: 2, batch: true }, { stone: 3, batch: false },
  ])('guards renovation before Building Tycoon with $stone stone and batch affordability $batch', ({ stone, batch }) => {
    const { session, original, selectableTiles } = openHammerCrusherPlan({ clay: batch ? 8 : 3, reed: batch ? 4 : 2, stone })
    const adjacent = [{ row: 0, col: 0 }, { row: 1, col: 1 }, { row: 2, col: 1 }]
    expect(selectableTiles).toEqual(expect.arrayContaining(adjacent))
    const result = session.commitSelectionChoice(0, { rooms: [adjacent[0]!] })
    expect(session.createSessionPrivateCursor().provisionalContinuationScopes)
      .toMatchObject([{ id: original!.id, guarded: true }])
    if (stone === 2) {
      expect(result).toMatchObject({ ok: false, error: 'commandRejected' })
      expect(result.state.players[0]!.rooms).toBe(2)
      const disconnected = { row: 0, col: 1 }
      expect(selectableTiles).toContainEqual(disconnected)
      expect(result.interaction).toMatchObject({
        request: { farm: { selectableTiles: expect.arrayContaining([adjacent[0], disconnected]) } },
      })
      assertRejectedUnchanged(session, () => session.commitSelectionChoice(0, { rooms: [disconnected] }))
      if (batch) {
        const two = session.commitSelectionChoice(0, { rooms: [adjacent[0]!, disconnected] })
        expect(two).toMatchObject({ ok: false, error: 'commandRejected' })
      }
      for (const room of adjacent.slice(1)) {
        const rejected = session.commitSelectionChoice(0, { rooms: [room] })
        expect(rejected.error).toBe('commandRejected')
      }
      const back = session.undoStep()
      expect(back.interaction).toMatchObject({ promptKey: 'ui.interactionHammerCrusherBuild' })
      const skip = session.resolveChoice(0, '__skip__')
      expect(skip.state.players[0]!.houseType).toBe('stone')
      expect(skip.state.players.slice(1).map(other => other.resources.food)).toEqual([2, 2, 2])
    } else {
      expect(declineBuildingTycoon(session)).toMatchObject({ rooms: 3, houseType: 'stone' })
    }
  })

  it('reuses a rejected single room in a discounted pair that leaves the reed for renovation', () => {
    const { session } = openHammerCrusherPlan({ wood: 2, stone: 4 }, ['D015_ClaySupports', 'A014_CarpentersHammer'])
    const first = { row: 0, col: 0 }
    const rooms = [first, { row: 0, col: 1 }]
    const single = session.commitSelectionChoice(0, { rooms: [first] })
    expect(single).toMatchObject({ ok: false, error: 'commandRejected' })
    expect(single.interaction).toMatchObject({ request: { farm: { selectableTiles: expect.arrayContaining(rooms) } } })
    assertRejectedUnchanged(session, () => session.commitSelectionChoice(0, { rooms: [first] }))
    const pair = session.commitSelectionChoice(0, { rooms })
    expect(pair.ok, pair.error).toBe(true)
    expect(pair.state.players[0]).toMatchObject({
      rooms: 4, roomTiles: expect.arrayContaining(rooms), houseType: 'clay',
      resources: { wood: 0, clay: 1, reed: 1, stone: 4 },
    })
    expect(declineBuildingTycoon(session)).toMatchObject({
      rooms: 4, houseType: 'stone', resources: { reed: 0, stone: 0 },
    })
  })

  it.each([
    { minor: 'A003_PaperKnife', extra: [], hand: [crier, artist], grain: 0 },
    { minor: 'A014_CarpentersHammer', extra: [packaging], hand: [crier, artist], grain: 0 },
    { minor: 'A014_CarpentersHammer', extra: [packaging], hand: [crier, artist], grain: 1 },
    { minor: 'A014_CarpentersHammer', extra: [packaging, freshman], hand: [crier], grain: 0 },
  ])('restores the reward when no improvement or replacement is legal ($extra, $grain grain)', ({ minor, extra, hand, grain }) => {
    const session = setup(teachers)
    const player = session.state.players[0]!
    player.minorHand = [minor]
    player.occupationPlayed.push(...extra)
    player.occupationHand = hand
    player.resources.grain = grain
    session.loadState(session.state)
    const played = hand.length === 1
      ? accept(session, session.takeAction(0, 'major-improvement'))
      : playCrier(session, 'major-improvement')
    const retry = houseAnimals(session, finishRewards(session, played))
    expect(retry.interaction).toMatchObject({ playerIndex: 0, promptKey: rewardPrompt })
    expect(retry.state.players.map(player => player.resources.food)).toEqual([0, 0, 0, 0])
    expect(retry.state.players[0]!.resources.cattle).toBe(0)
    const undo = session.undoAction()
    expect(undo.ok, undo.error).toBe(true)
    expect(undo.state.actionSpaces.find(space => space.id === 'major-improvement')!.takenBy).toEqual([])
    expect(undo.state.players[0]!.occupationHand).toContain(crier)
    expect(session.takeAction(0, 'forest').ok).toBe(true)
  })

  it('keeps Packaging Artist into Freshman playable after the handoff without grain or an oven', () => {
    const session = setup(teachers)
    const player = session.state.players[0]!
    player.minorHand = ['A014_CarpentersHammer']
    player.occupationPlayed.push(packaging, freshman)
    session.loadState(session.state)
    const housing = finishRewards(session, playCrier(session, 'major-improvement'))
    const housed = houseAnimals(session, housing)
    expect(housed.interaction).toMatchObject({ request: { kind: 'confirm-player-switch' } })
    let response = confirmPlayerSwitch(session)
    for (const sourceCard of [packaging, freshman]) {
      expect(getChoiceOptions(response)).toMatchObject([{ sourceCard }])
      response = accept(session, response)
    }
    expect(response.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
    expect(response.state.players[0]!.occupationPlayed.slice(-2)).toEqual([crier, artist])
    expect(response.state.players.map(p => p.resources.food)).toEqual([0, 2, 2, 2])
    expect(response.state.players[0]!.resources.cattle).toBe(1)
  })

  it('also protects Lessons used by an extra placement from Walking Boots', () => {
    const session = setup(writing)
    session.state.players[0]!.minorHand = ['B022_WalkingBoots']
    session.state.players[0]!.resources.food = 0
    session.state.availableMajorImprovements = []
    session.loadState(session.state)
    const extra = session.takeAction(0, 'major-improvement')
    expect(extra.interaction).toMatchObject({ promptKey: 'ui.interactionPlaceFarmerExtra' })
    accept(session, session.resolveChoice(0, 'lessons-4'))
    const housing = finishRewards(session, session.resolveChoice(0, crier))
    const retry = houseAnimals(session, housing)
    expect(retry.interaction).toMatchObject({ playerIndex: 0, promptKey: rewardPrompt })
    expect(retry.state.players.map(player => player.resources.food)).toEqual([0, 0, 0, 0])
    expectPaidOnce(session, houseAnimals(session, finishRewards(session, retry, 0, 'food')))
  })

  it.each(['place-farmer-on-space', 'move-farmer-to-space', 'use-linked-space'])(
    'recovers the committed Lessons use after %s',
    actionId => {
      const session = setup(writing)
      const helper = '__TEST_use_lessons__'
      session.state.players[0]!.resources.food = 0
      session.state.players[0]!.minorPlayed.push(helper)
      session.loadState(session.state)
      loadTestCardImpls(session, {
        [helper]: { listeners: [{
          id: helper, cardIds: [helper], actionSpaces: ['day-laborer'], phases: ['after'], mandatory: true,
          handler: ({ actionSpaceUse }) => ({
            sourceCard: helper,
            flow: {
              type: 'leaf', actionId, sourceCard: helper,
              params: { spaceId: 'lessons-4', targetSpaceId: 'lessons-4', ...actionSpaceUse?.personUse },
            },
          }),
        }] },
      })
      let desk = session.takeAction(0, 'day-laborer')
      if (actionId === 'move-farmer-to-space') desk = session.resolveChoice(0, 'lessons-4')
      expect(desk.interaction).toMatchObject({ sourceCard: writing })
      accept(session, desk)
      const housing = finishRewards(session, session.resolveChoice(0, crier))
      const retry = houseAnimals(session, housing)
      expect(retry.interaction).toMatchObject({ playerIndex: 0, promptKey: rewardPrompt })
      expect(retry.state.players.map(player => player.resources.food)).toEqual([0, 0, 0, 0])
      expectPaidOnce(session, houseAnimals(session, finishRewards(session, retry, 0, 'food')))
    },
  )

  it('links an extra occupation with its own before response to the waiting space', () => {
    const session = setup(writing)
    const helper = '__TEST_before_occupation__'
    session.state.players[1]!.occupationPlayed = [helper]
    session.loadState(session.state)
    loadTestCardImpls(session, {
      [helper]: { listeners: [{
        id: helper, cardIds: [helper], scope: 'opponent', actions: ['occupation'], phases: ['before'],
        handler: () => ({
          sourceCard: helper,
          flow: { type: 'leaf', actionId: 'gain', params: { food: 1 }, optional: true, sourceCard: helper },
        }),
      }] },
    })
    const handoff = accept(session, session.takeAction(0, 'lessons-4'))
    expect(handoff.interaction).toMatchObject({ request: { kind: 'confirm-player-switch' } })
    const scopes = session.createSessionPrivateCursor().provisionalContinuationScopes
    expect(scopes).toHaveLength(2)
    const parent = scopes.find(scope => !scope.parentScopeId)
    expect(scopes.find(scope => scope !== parent)?.parentScopeId).toBe(parent!.id)
    expect(session.undoStep().ok).toBe(true)
    expect(session.createSessionPrivateCursor().provisionalContinuationScopes).toEqual([])
  })

  it('keeps Paper Maker available to fund the second occupation after the other seats respond', () => {
    const session = setup(writing)
    session.state.players[0]!.occupationPlayed[1] = 'B109_PaperMaker'
    session.state.players[0]!.resources.wood = 1
    session.loadState(session.state)
    accept(session, session.takeAction(0, 'lessons-4'))
    session.resolveChoice(0, '__skip__')
    const housing = finishRewards(session, session.resolveChoice(0, crier))
    houseAnimals(session, housing)
    const paper = confirmPlayerSwitch(session)
    expect(paper.interaction).toMatchObject({ sourceCard: 'B109_PaperMaker' })
    const paid = accept(session, paper)
    expect(paid.state.players[0]!.resources).toMatchObject({ wood: 0, food: 1 })
    expect(paid.state.players[0]!.occupationPlayed.slice(-2)).toEqual([crier, artist])
    expect(session.createSessionPrivateCursor().provisionalContinuationScopes).toEqual([])
  })

  it('rejects a draw triggered by reserve cooking under the guard', () => {
    const session = setup(writing)
    const trigger = '__TEST_cook_and_draw__'
    session.state.players[0]!.improvements = ['Major_Fireplace1']
    session.state.players[0]!.minorPlayed.push(trigger)
    session.state.ordinaryCardDecks.occupation = ['A119_FirewoodCollector']
    session.loadState(session.state)
    loadTestCardImpls(session, {
      [trigger]: { listeners: [{
        id: trigger, cardIds: [trigger], actions: ['exchange'], phases: ['after'], mandatory: true,
        handler: () => ({
          sourceCard: trigger,
          flow: { type: 'leaf', actionId: 'draw-ordinary-cards', sourceCard: trigger, actionContext: { cardType: 'occupation', count: 1 } },
        }),
      }] },
    })
    const { interaction } = finishRewards(session, playCrier(session, 'lessons-4'), 0, 'food')
    assert.ok(interaction.stateId === 'wait' && interaction.request.kind === 'animal-reorg')
    const recipe = interaction.request.reserveCooking?.catalog.find(entry => entry.from.cattle === 1)
    assert.ok(recipe)
    const zones = interaction.request.zones.map(zone => ({ ...zone, animalType: null, animalCount: 0 }))
    assertRejectedUnchanged(session, () => session.resolveChoice(0, 'cook-reserve', {
      zones, requestKey: interaction.requestKey,
      exchanges: [{ sourceId: recipe.sourceId, exchangeIndex: recipe.exchangeIndex, count: 1 }],
    }))
    expect(session.state.ordinaryCardDecks.occupation).toEqual(['A119_FirewoodCollector'])
    expect(session.getOutcomeRehearsalOffer(0)).toBeUndefined()
    expectPaidOnce(session, houseAnimals(session, session.getState()))
  })

  it.each(['skip', 'food'] as const)('allows reserve cooking before Lessons after choosing %s', reward => {
    const session = setup(writing)
    const actor = session.state.players[0]!
    actor.improvements = ['Major_Fireplace1']
    actor.occupationPlayed[1] = 'C139_BasketmakersWife'
    actor.resources.reed = 1
    session.state.availableMajorImprovements = session.state.availableMajorImprovements.filter(id => id !== 'Major_Fireplace1')
    session.loadState(session.state)
    const { interaction } = finishRewards(session, playCrier(session, 'lessons-4'), 0, reward)
    assert.ok(interaction.stateId === 'wait' && interaction.request.kind === 'animal-reorg')
    const recipe = interaction.request.reserveCooking?.catalog.find(entry => entry.from.cattle === 1)
    assert.ok(recipe)
    const zones = interaction.request.zones.map(zone => ({ ...zone, animalType: null, animalCount: 0 }))
    const cook = (sourceId: string, exchangeIndex: number) => session.resolveChoice(0, 'cook-reserve', {
      zones, requestKey: interaction.requestKey, exchanges: [{ sourceId, exchangeIndex, count: 1 }],
    })
    if (reward === 'food') {
      expect(interaction.anytimeActions).toEqual([])
      assertRejectedUnchanged(session, () => session.takeAnytimeAction(0, 'exchange'))
      assertRejectedUnchanged(session, () => cook('C139_BasketmakersWife', 0))
    }
    const cooked = cook(recipe.sourceId, recipe.exchangeIndex)
    expect(cooked.ok, cooked.error).toBe(true)
    expect(cooked.state.players[0]!.resources).toMatchObject({ cattle: 0, reed: 1 })
    session.resolveChoice(0, 'confirm', { zones })
    const result = confirmPlayerSwitch(session)
    expect(result.state.players[0]!.occupationPlayed.slice(-2)).toEqual([crier, artist])
    expect(result.state.players[0]!.resources.food).toBe(reward === 'skip' ? 1 : 3)
    expect(session.createSessionPrivateCursor().provisionalContinuationScopes).toEqual([])
  })
})
