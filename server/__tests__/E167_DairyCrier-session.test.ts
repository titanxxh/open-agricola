import { describe, expect, it, afterEach } from 'vitest'
import { GameSession, type SessionResponse } from '../game/authoritative-session'
import { setWorkersAtHome } from '../../shared/domain/player'
import { rehydrateState, serializeSessionSnapshot } from '../../shared/session/serialization'
import { setFencesForTest } from '../../shared/cards/__tests__/__fixtures__/fence'
import { stabilizeRandomHands } from './_helpers/stabilize-random-hands'

import '../../shared/cards/A/A085_Homekeeper'
import '../../shared/cards/E/E167_DairyCrier'
import assert from 'node:assert/strict'
import { assertRejectedUnchanged } from './_helpers/negative-rule-audit'
import * as audit58Livestock from './_helpers/audit/ae-negative-58-livestock'

const CARD_ID = 'E167_DairyCrier'
const FILLER = 'A085_Homekeeper'
type Reward = 'food' | 'sheep' | 'pass'

const setup = () => {
  const session = new GameSession(7167, undefined, { playerCount: 4 })
  stabilizeRandomHands(session.state.players)
  const state = session.getState().state
  state.currentPlayerIndex = 0
  state.round = 14
  state.roundPhase = 'work'
  state.players.forEach((player, index) => {
    player.minorHand = ['__test_placeholder__']
    player.occupationHand = index === 0 ? [CARD_ID, FILLER] : ['__test_placeholder__']
    player.minorPlayed = []
    player.occupationPlayed = []
    player.improvements = []
    player.cardStates = {}
    Object.assign(player.resources, {
      wood: 0, clay: 0, reed: 0, stone: 0, food: 0, grain: 0, vegetable: 0,
      sheep: 0, boar: 0, cattle: 0, begging: 0,
    })
    setWorkersAtHome(state, player, 2)
    player.pastures = [{
      id: `dairy-pasture-${index}`,
      size: 1,
      tiles: [{ row: 0, col: 2 }],
      stableCount: 0,
      animalType: null,
      animalCount: 0,
    }]
    setFencesForTest(player, 4)
  })
  session.loadState(state)
  return session
}

const optionsOf = (response: SessionResponse) => response.interaction.stateId === 'wait'
  ? response.interaction.request.options ?? []
  : []

const playDairyCrier = (session: GameSession) => {
  let response = session.takeAction(0, 'lessons')
  expect(response.ok, response.error).toBe(true)
  if (response.interaction.stateId !== 'wait') return response
  const option = optionsOf(response).find((candidate) => candidate.value === CARD_ID)
  expect(option).toBeDefined()
  response = session.resolveChoice(response.interaction.playerIndex, option!.value)
  expect(response.ok, response.error).toBe(true)
  return response
}

const arrangeAnimals = (session: GameSession, response: SessionResponse) => {
  expect(response.interaction.stateId).toBe('wait')
  if (response.interaction.stateId !== 'wait'
    || response.interaction.request.kind !== 'animal-reorg') return response
  const playerIndex = response.interaction.playerIndex
  const player = response.state.players[playerIndex]!
  const house = response.interaction.request.zones.find((zone) => zone.zoneType === 'house')
  const zones = response.interaction.request.zones.map((zone) => {
    if (zone.id === house?.id && player.resources.cattle > 0) {
      return { ...zone, animalType: 'cattle' as const, animalCount: 1 }
    }
    if (zone.zoneType === 'pasture' && player.resources.sheep > 0) {
      return { ...zone, animalType: 'sheep' as const, animalCount: Math.min(2, zone.capacity) }
    }
    return { ...zone, animalType: null, animalCount: 0 }
  })
  return session.resolveChoice(playerIndex, 'confirm', { zones })
}

const resolveDairyCrier = (
  session: GameSession,
  initial: SessionResponse,
  rewards: readonly Reward[],
  prompts: string[] = [],
) => {
  let response = initial
  let safety = 40
  while (safety-- > 0 && response.interaction.stateId === 'wait') {
    const request = response.interaction.request
    if (!request.kind.startsWith('confirm-')) prompts.push(`${request.kind} ${response.interaction.playerIndex}`)
    if (request.kind === 'animal-reorg') {
      response = arrangeAnimals(session, response)
      continue
    }
    if (request.kind === 'confirm-player-switch') {
      response = session.resolveChoice(request.fromPlayerIndex, 'confirm')
      continue
    }
    if (request.kind === 'confirm-next-player') break
    const playerIndex = response.interaction.playerIndex
    const reward = rewards[playerIndex]
    const option = reward === 'pass'
      ? optionsOf(response).find((candidate) => candidate.value === '__skip__')
      : optionsOf(response).find((candidate) =>
        candidate.effectPreview?.resourcesGained?.[reward] === 2,
      )
    if (!option) break
    response = session.resolveChoice(playerIndex, option.value)
    expect(response.ok, response.error).toBe(true)
  }
  expect(safety).toBeGreaterThan(0)
  return response
}

describe('E167 Dairy Crier parity', () => {
  it('E167 S1: Dairy Crier can be played as the first occupation in a four-player game', () => {
    const session = setup()

    const response = resolveDairyCrier(
      session, playDairyCrier(session), ['pass', 'pass', 'pass', 'pass'],
    )

    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.occupationPlayed).toContain(CARD_ID)
    expect(response.state.players[0]!.resources.food).toBe(0)
  })

  it('E167 S2: every player can choose two food and the owner also gains one cattle', () => {
    const session = setup()

    const response = resolveDairyCrier(
      session, playDairyCrier(session), ['food', 'food', 'food', 'food'],
    )

    expect(response.state.players.map((player) => player.resources.food)).toEqual([2, 2, 2, 2])
    expect(response.state.players.map((player) => player.resources.cattle)).toEqual([1, 0, 0, 0])
  })

  it('E167 S3: every player can choose two sheep and keep them in a pasture', () => {
    const session = setup()

    const response = resolveDairyCrier(
      session, playDairyCrier(session), ['sheep', 'sheep', 'sheep', 'sheep'],
    )

    expect(response.state.players.map((player) => player.resources.sheep)).toEqual([2, 2, 2, 2])
    expect(response.state.players[0]!.resources.cattle).toBe(1)
  })

  it('E167 S4: the four players choose their rewards independently', () => {
    const session = setup()

    const response = resolveDairyCrier(
      session, playDairyCrier(session), ['food', 'sheep', 'pass', 'food'],
    )

    expect(response.state.players.map((player) => ({
      food: player.resources.food,
      sheep: player.resources.sheep,
    }))).toEqual([
      { food: 2, sheep: 0 },
      { food: 0, sheep: 2 },
      { food: 0, sheep: 0 },
      { food: 2, sheep: 0 },
    ])
  })

  it('E167 S5: every player may decline while the owner still gains one cattle', () => {
    const session = setup()

    const response = resolveDairyCrier(
      session, playDairyCrier(session), ['pass', 'pass', 'pass', 'pass'],
    )

    expect(response.state.players.map((player) => player.resources.food)).toEqual([0, 0, 0, 0])
    expect(response.state.players.map((player) => player.resources.sheep)).toEqual([0, 0, 0, 0])
    expect(response.state.players[0]!.resources.cattle).toBe(1)
  })

  it('E167 S6: the owner receives cattle only after all four reward choices', () => {
    const session = setup()
    const pending = playDairyCrier(session)

    expect(pending.state.players[0]!.resources.cattle).toBe(0)
    expect(pending.interaction.stateId).toBe('wait')
    const response = resolveDairyCrier(session, pending, ['food', 'food', 'food', 'food'])
    const gains = response.state.events.filter((event) => event.type === 'resource.moved'
      && event.sourceCardId === CARD_ID && event.to.kind === 'player')
    expect(gains.map((event) => ({ resources: event.resources, to: event.to }))).toEqual([
      ...response.state.players.map((player) => ({ resources: { food: 2 }, to: { kind: 'player', playerId: player.id } })),
      { resources: { cattle: 1 }, to: { kind: 'player', playerId: response.state.players[0]!.id } },
    ])
  })

  it.each<{ reward: Reward; prompts: string[] }>([
    { reward: 'sheep', prompts: [
      'choice 0', 'choice 1', 'animal-reorg 1', 'choice 2', 'animal-reorg 2', 'choice 3', 'animal-reorg 3', 'animal-reorg 0',
    ] },
    { reward: 'food', prompts: ['choice 0', 'choice 1', 'choice 2', 'choice 3', 'animal-reorg 0'] },
  ])('E167 S7: the prompts when every player takes $reward', ({ reward, prompts }) => {
    const session = setup()
    const seen: string[] = []

    resolveDairyCrier(session, playDairyCrier(session), [reward, reward, reward, reward], seen)

    expect(seen).toEqual(prompts)
  })

  it.each([
    { how: 'cooks', cooking: 1, used: ['resource.exchanged', 'anytime.completed', 'farm.animalMoved'], logged: ['log.actionDetail', 'log.farmAnimalMoved'] },
    { how: 'discards', cooking: 0, used: ['farm.animalMoved', 'farm.animalDiscarded'], logged: ['log.farmAnimalMoved', 'log.reorganizeDiscard'] },
  ])('records the sheep before the other player $how one', ({ cooking, used, logged }) => {
    const session = setup()
    const cook = session.state.players[1]!
    cook.pastures = []
    cook.fenceSegments = []
    cook.improvements = ['Major_Fireplace1']
    session.loadState(session.state)
    playDairyCrier(session)
    session.resolveChoice(0, '__skip__')
    let response = session.resolveChoice(0, 'confirm')
    response = session.resolveChoice(1, optionsOf(response).find(option => option.effectPreview?.resourcesGained?.sheep === 2)!.value)
    assert.ok(response.interaction.stateId === 'wait' && response.interaction.request.kind === 'animal-reorg')
    const { request, requestKey } = { request: response.interaction.request, requestKey: response.interaction.requestKey }
    const zones = request.zones.map(zone => zone.zoneType === 'house'
      ? { ...zone, animalType: 'sheep' as const, animalCount: 1 } : { ...zone, animalType: null, animalCount: 0 })
    if (cooking) {
      const { sourceId, exchangeIndex } = request.reserveCooking!.catalog.find(({ from }) => from.sheep === 1)!
      expect(session.resolveChoice(1, 'cook-reserve', { zones, requestKey, exchanges: [{ sourceId, exchangeIndex, count: 1 }] }).ok).toBe(true)
    }
    response = session.resolveChoice(1, 'confirm', { zones })
    expect(response.ok, response.error).toBe(true)
    const gained = response.state.events.findIndex(event => event.type === 'resource.moved' && event.resources.sheep === 2)
    expect(response.state.events.slice(gained + 1).map(event => event.type)).toEqual(used)
    const keys = response.state.log.toReversed().map(entry => entry.key)
    expect(keys.slice(keys.lastIndexOf('log.cardEffectGain') + 1)).toEqual(logged)
  })

  it('restores the reward sequence before granting the final cattle', () => {
    const session = setup()
    const pending = playDairyCrier(session)
    expect(pending.state.players[0]!.resources.cattle).toBe(0)
    const snapshot = serializeSessionSnapshot(session.state, session)
    const restored = new GameSession(rehydrateState(JSON.parse(JSON.stringify(snapshot))))
    const response = resolveDairyCrier(restored, restored.getState(), ['food', 'sheep', 'pass', 'food'])
    expect(response.ok, response.error).toBe(true)
    expect(response.state.players.map((player) => player.resources.food)).toEqual([2, 0, 0, 2])
    expect(response.state.players[0]!.resources.cattle).toBe(1)
  })

})

describe('ae-negative-58-livestock', () => {
  const { sessions, gainOf, save, play, dairy, resolveDairy } = audit58Livestock
  afterEach(() => sessions.splice(0).forEach(session => session.dispose()))
  it('E167 N1 real purchase gives four independent mixed rewards then exactly one owner cattle after every decision', () => {
    const session = dairy(), pending = play(session, 'E167_DairyCrier')
    assert.equal(pending.state.players[0]!.resources.cattle, 0)
    const { response, visited } = resolveDairy(session, pending, ['food', 'sheep', 'pass', 'food'])
    assert.deepEqual(visited, [0, 1, 2, 3])
    assert.deepEqual(response.state.players.map(player => ({ food: player.resources.food, sheep: player.resources.sheep, cattle: player.resources.cattle })), [{ food: 2, sheep: 0, cattle: 1 }, { food: 0, sheep: 2, cattle: 0 }, { food: 0, sheep: 0, cattle: 0 }, { food: 2, sheep: 0, cattle: 0 }])
    const gains = response.state.events.flatMap(event => event.type === 'resource.moved' && event.sourceCardId === 'E167_DairyCrier' && event.to.kind === 'player' ? [{ resources: event.resources, to: event.to }] : [])
    assert.deepEqual(gains, [{ resources: { food: 2 }, to: { kind: 'player', playerId: response.state.players[0]!.id } }, { resources: { sheep: 2 }, to: { kind: 'player', playerId: response.state.players[1]!.id } }, { resources: { food: 2 }, to: { kind: 'player', playerId: response.state.players[3]!.id } }, { resources: { cattle: 1 }, to: { kind: 'player', playerId: response.state.players[0]!.id } }])
    save('E167-N1', { pending, response, visited })
  })
  it('E167 N2 all food all sheep and all declines preserve independent choice while owner always gets one cattle', () => {
    for (const reward of ['food', 'sheep', 'pass'] as const) {
      const session = dairy(), pending = play(session, 'E167_DairyCrier'), { response, visited } = resolveDairy(session, pending, [reward, reward, reward, reward])
      assert.deepEqual(visited, [0, 1, 2, 3])
      assert.deepEqual(response.state.players.map(player => player.resources.food), Array(4).fill(reward === 'food' ? 2 : 0))
      assert.deepEqual(response.state.players.map(player => player.resources.sheep), Array(4).fill(reward === 'sheep' ? 2 : 0))
      assert.deepEqual(response.state.players.map(player => player.resources.cattle), [1, 0, 0, 0])
      save(`E167-N2-${reward}`, { pending, response })
    }
  })
  it('E167 N3 wrong player and unknown reward reject without altering pending before one valid four-player reward sequence', () => {
    const session = dairy(), pending = play(session, 'E167_DairyCrier')
    assert.ok(pending.interaction.stateId === 'wait' && pending.interaction.request.kind === 'choice')
    const option = pending.interaction.request.options.find(option => gainOf(option)?.food === 2)
    assert.ok(option)
    const wrongActor = assertRejectedUnchanged(session, () => session.resolveChoice(1, option.value))
    const wrongChoice = assertRejectedUnchanged(session, () => session.resolveChoice(0, '__invalid_reward__'))
    const { response, visited } = resolveDairy(session, pending, ['food', 'food', 'food', 'food'])
    assert.deepEqual(visited, [0, 1, 2, 3])
    assert.deepEqual(response.state.players.map(player => player.resources.food), [2, 2, 2, 2])
    assert.deepEqual(response.state.players.map(player => player.resources.cattle), [1, 0, 0, 0])
    save('E167-N3', { pending, wrongActor, wrongChoice, response })
  })
  it('E167 N4 restoring the actual pending purchase resumes four rewards once and retains the final cattle order', () => {
    const session = dairy(), pending = play(session, 'E167_DairyCrier')
    const snapshot = serializeSessionSnapshot(session.state, session)
    const restored = new GameSession(rehydrateState(JSON.parse(JSON.stringify(snapshot))))
    sessions.push(restored)
    const { response, visited } = resolveDairy(restored, restored.getState(), ['food', 'sheep', 'pass', 'food'])
    assert.deepEqual(visited, [0, 1, 2, 3])
    assert.deepEqual(response.state.players.map(player => player.resources.food), [2, 0, 0, 2])
    assert.deepEqual(response.state.players.map(player => player.resources.sheep), [0, 2, 0, 0])
    assert.deepEqual(response.state.players.map(player => player.resources.cattle), [1, 0, 0, 0])
    save('E167-N4', { pending, snapshot, response })
  })
})
