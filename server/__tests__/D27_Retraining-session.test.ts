import { CardRegistry as TestCardRegistry } from '../../shared/cards/registry'
import { withActiveRegistry } from '../../shared/cards/active-registry'
import { createOfficialCardRegistry } from '../../shared/cards/__tests__/card-environment'
import { type SessionResponse } from '../game/authoritative-session'
import { resolveTriggerIfPresent } from './_helpers/trigger-select'

import { describe, expect, it, afterEach } from 'vitest'
import { GameSession } from '../game/authoritative-session'
import { stabilizeRandomHands } from './_helpers/stabilize-random-hands'
import { getRegisteredCardListeners, executeCardListener, type CardListenerContext } from '../../shared/cards/card-listeners'
import { setCardFlag, isCardFlagged } from '../../shared/cards/helpers/card-state'
import { setWorkersAtHome } from '../../shared/domain/player'
import type { GameState, PlayerState, ActionSpace, ActionChoiceOption } from '../../shared/contract/types'

import { D027_Retraining_impl } from '../../shared/cards/D/D027_Retraining'
import { ACTION_SNAPSHOT_CARD_ID } from '../../shared/cards/helpers/action-snapshot-state'
import assert from 'node:assert/strict'
import * as audit33Native from './_helpers/audit/ae-negative-33-native'
import { createWorkSession } from './_helpers/session-fixtures'
import { markAllWorkersUsed } from '../../shared/domain/player'
import '../../shared/cards/D/D013_Trowel'

const CARD_ID = 'D027_Retraining'

const createPlayer = (id = 'p1'): PlayerState =>
  ({
    id, name: id, color: 'red',
    resources: {
      wood: 0, clay: 0, reed: 0, stone: 0, food: 0,
      grain: 0, vegetable: 0, sheep: 0, boar: 0, cattle: 0, begging: 0,
    },
    workers: [
      { id: '1', isActive: true, isNewborn: false },
      { id: '2', isActive: true, isNewborn: false },
      { id: '3', isActive: false, isNewborn: false },
      { id: '4', isActive: false, isNewborn: false },
      { id: '5', isActive: false, isNewborn: false },
    ],
    rooms: 2, houseType: 'wood' as const,
    fields: [], fences: 0, roomTiles: [{ row: 0, col: 0 }, { row: 1, col: 0 }],
    stableTiles: [],
    improvements: [], minorHand: [], minorPlayed: [],
    occupationHand: [], occupationPlayed: [],houseAnimals: {}, stableAnimals: {},
    pastures: [], fenceSegments: [],
    majorEffects: { wellRounds: 0 }, startPlayer: false,
    activeModifiers: [],
    cardStates: {},
  }) as unknown as PlayerState

const createState = (players: PlayerState[], majors: string[] = []): GameState =>
  ({
    round: 3, currentPlayerIndex: 0, players,
    actionSpaces: [], log: [],
    roundActionOrder: Array.from({ length: 14 }).map(() => null),
    gameSeed: 1, availableMajorImprovements: majors,
    futureMeeples: [], pendingFutureMeeples: [],
    gameOver: false,
  }) as GameState

const createSpace = (id: string): ActionSpace =>
  ({
    id, nameKey: `actions.${id}.name`, descriptionKey: `actions.${id}.description`,
    roundAvailable: 1, gainPerRound: {},
    canBeExecutedByPlayer: () => true, execute: () => ({ type: 'ok' }),
    takenBy: [],
  }) as unknown as ActionSpace

const findListener = (ruleOwner: TestCardRegistry, id: string) =>
  {
  const lookupRule1 = () => getRegisteredCardListeners().find((l) => l.id === id)
  return withActiveRegistry(ruleOwner, lookupRule1)
}

const setupSwapSession = () => {
  const session = new GameSession(42)
  stabilizeRandomHands(session.state.players)
  const state = session.getState().state
  state.players = state.players.slice(0, 2)
  state.currentPlayerIndex = 0
  state.round = 1

  const player = state.players[0]!
  player.minorPlayed.push(CARD_ID)
  player.improvements = ['Major_Joinery']
  player.minorHand = ['__test_placeholder__']
  player.occupationHand = ['__test_placeholder__']
  setCardFlag(player, CARD_ID, true)
  setWorkersAtHome(state, player, 2)
  state.availableMajorImprovements = ['Major_Pottery', 'Major_Basket']
  const forest = state.actionSpaces.find((space) => space.id === 'forest')!
  forest.resources = { ...(forest.resources ?? {}), wood: 1 }

  session.loadState(state)
  return session
}

describe('D027_Retraining listeners', () => {
  const inTurn = (player: PlayerState, token: number) => {
    player.cardStates = { ...player.cardStates, [ACTION_SNAPSHOT_CARD_ID]: { extraData: { token } } }
    return player
  }
  const endTurn = (ruleRegistry: TestCardRegistry, state: GameState, player: PlayerState) =>
    withActiveRegistry(ruleRegistry, () => D027_Retraining_impl.effect!.onEndTurn!(state, player))
  const swapLeaf = (from: string, to: string) => ({
    type: 'leaf',
    actionId: 'special-effect',
    sourceCard: CARD_ID,
    params: { kind: 'swap-improvement-with-board', from, to },
  })

  it('registers only the renovation listener and an end-of-turn effect', () => {
    const ruleRegistry = createOfficialCardRegistry()
    expect(findListener(ruleRegistry, 'D27-retraining-after-renovation')).toBeDefined()
    expect(findListener(ruleRegistry, 'D27-retraining-after-place-farmer')).toBeUndefined()
    expect(D027_Retraining_impl.effect?.onEndTurn).toBeDefined()
  })

  it('renovation listener records the current turn token without mutating immediately', () => {
    const ruleRegistry = createOfficialCardRegistry()
    const listener = findListener(ruleRegistry, 'D27-retraining-after-renovation')!
    const player = inTurn(createPlayer('p1'), 7)
    player.minorPlayed.push(CARD_ID)
    const state = createState([player])

    const result = withActiveRegistry(ruleRegistry, () => executeCardListener(listener, {
      state, player, space: createSpace('renovate-house'),
      actionId: 'renovate-house', phase: 'after',
    } as unknown as CardListenerContext))

    expect(result?.flow).toEqual({
      type: 'leaf',
      actionId: 'special-effect',
      sourceCard: CARD_ID,
      params: { kind: 'set-extra-data', key: 'renovatedTurnToken', value: 7 },
    })
    expect(player.cardStates[CARD_ID]).toBeUndefined()
  })

  it('renovation listener records nothing outside a turn', () => {
    const ruleRegistry = createOfficialCardRegistry()
    const listener = findListener(ruleRegistry, 'D27-retraining-after-renovation')!
    const player = createPlayer('p1')
    player.minorPlayed.push(CARD_ID)
    const state = createState([player])

    const result = withActiveRegistry(ruleRegistry, () => executeCardListener(listener, {
      state, player, space: createSpace('renovate-house'),
      actionId: 'renovate-house', phase: 'after',
    } as unknown as CardListenerContext))

    expect(result).toBeUndefined()
  })

  it('end of the renovating turn offers Joinery→Pottery without immediate mutation', () => {
    const ruleRegistry = createOfficialCardRegistry()
    const player = inTurn(createPlayer('p1'), 7)
    player.minorPlayed.push(CARD_ID)
    player.improvements.push('Major_Joinery')
    player.cardStates[CARD_ID] = { extraData: { renovatedTurnToken: 7 } }
    const state = createState([player], ['Major_Pottery'])

    expect(endTurn(ruleRegistry, state, player)).toEqual({
      type: 'seq', optional: true, children: [swapLeaf('Major_Joinery', 'Major_Pottery')],
    })
    expect(state.availableMajorImprovements).toContain('Major_Pottery')
    expect(player.improvements).toContain('Major_Joinery')
  })

  it('end of the renovating turn offers Pottery→Basket when Pottery is played', () => {
    const ruleRegistry = createOfficialCardRegistry()
    const player = inTurn(createPlayer('p1'), 7)
    player.minorPlayed.push(CARD_ID)
    player.improvements.push('Major_Pottery')
    player.cardStates[CARD_ID] = { extraData: { renovatedTurnToken: 7 } }
    const state = createState([player], ['Major_Basket'])

    expect(endTurn(ruleRegistry, state, player)).toEqual({
      type: 'seq', optional: true, children: [swapLeaf('Major_Pottery', 'Major_Basket')],
    })
  })

  it('end of a later turn offers nothing for a renovation in an earlier turn', () => {
    const ruleRegistry = createOfficialCardRegistry()
    const player = inTurn(createPlayer('p1'), 8)
    player.minorPlayed.push(CARD_ID)
    player.improvements.push('Major_Joinery')
    player.cardStates[CARD_ID] = { extraData: { renovatedTurnToken: 7 } }
    const state = createState([player], ['Major_Pottery'])

    expect(endTurn(ruleRegistry, state, player)).toBeUndefined()
  })

  it('a flag saved before the Turn Scope change is cleared by flow at the next turn end', () => {
    const ruleRegistry = createOfficialCardRegistry()
    const player = inTurn(createPlayer('p1'), 8)
    player.minorPlayed.push(CARD_ID)
    setCardFlag(player, CARD_ID, true)
    const state = createState([player], [])

    expect(endTurn(ruleRegistry, state, player)).toEqual({
      type: 'leaf',
      actionId: 'special-effect',
      sourceCard: CARD_ID,
      params: { kind: 'set-flag', flag: false },
    })
    expect(isCardFlagged(player, CARD_ID)).toBe(true)
  })

  it('a saved flag: declining the optional swap clears the flag but leaves board and player majors unchanged', () => {
    const session = setupSwapSession()

    const resp = session.takeAction(0, 'forest')

    expect(resp.ok).toBe(true)
    expect(resp.interaction.stateId).toBe('wait')
    expect(isCardFlagged(resp.state.players[0]!, CARD_ID)).toBe(false)
    expect(resp.state.players[0]!.improvements).toContain('Major_Joinery')
    expect(resp.state.players[0]!.improvements).not.toContain('Major_Pottery')
    expect(resp.state.availableMajorImprovements).toContain('Major_Pottery')

    const declined = session.resolveChoice(0, '__skip__')

    expect(declined.ok).toBe(true)
    expect(declined.state.players[0]!.improvements).toContain('Major_Joinery')
    expect(declined.state.players[0]!.improvements).not.toContain('Major_Pottery')
    expect(declined.state.availableMajorImprovements).toContain('Major_Pottery')
    expect(declined.state.availableMajorImprovements).not.toContain('Major_Joinery')
  })

  it('a saved flag: accepting the optional swap exchanges the player major with the board', () => {
    const session = setupSwapSession()

    const resp = session.takeAction(0, 'forest')

    expect(resp.ok).toBe(true)
    expect(resp.interaction.stateId).toBe('wait')
    const acceptOption = resp.interaction.request.options?.find((option: ActionChoiceOption) => option.value !== '__skip__')
    expect(acceptOption).toBeDefined()

    const accepted = session.resolveChoice(0, acceptOption!.value)

    expect(accepted.ok).toBe(true)
    expect(accepted.state.players[0]!.improvements).toContain('Major_Pottery')
    expect(accepted.state.players[0]!.improvements).not.toContain('Major_Joinery')
    expect(accepted.state.availableMajorImprovements).toContain('Major_Joinery')
    expect(accepted.state.availableMajorImprovements).not.toContain('Major_Pottery')
  })
})

describe('D027 Retraining parity', () => {
  const CARD_ID = 'D027_Retraining'

  const FILLER = '__test_placeholder__'

  const options = (response: SessionResponse) => response.interaction.stateId === 'wait'
    ? response.interaction.request.options ?? []
    : []

  const setup = ({
    played = true, occupations = 1, major, targetOwner = -1,
  }: {
    played?: boolean
    occupations?: number
    major?: 'Major_Joinery' | 'Major_Pottery'
    targetOwner?: number
  } = {}) => {
    const session = new GameSession(6027, undefined, { playerCount: 2 })
    const state = session.getState().state
    stabilizeRandomHands(state.players)
    state.currentPlayerIndex = 0
    state.round = 14
    state.roundPhase = 'work'
    state.actionSpaces.forEach((space) => {
      space.takenBy = []
      if (space.id === 'house-redevelopment') space.roundAvailable = 1
    })
    state.players.forEach((player, index) => {
      setWorkersAtHome(state, player, index === 0 ? 2 : 0)
      player.minorHand = [FILLER]
      player.occupationHand = [FILLER]
      player.minorPlayed = []
      player.occupationPlayed = []
      player.improvements = []
      player.cardStates = {}
      player.houseType = 'wood'
      player.rooms = 2
      player.resources = {
        ...player.resources,
        wood: 0, clay: 0, reed: 0, stone: 0, food: 0, grain: 0, vegetable: 0,
        sheep: 0, boar: 0, cattle: 0, begging: 0,
      }
    })
    const owner = state.players[0]!
    owner.minorHand = played ? [FILLER] : [CARD_ID]
    owner.minorPlayed = played ? [CARD_ID] : []
    owner.occupationPlayed = occupations > 0 ? ['A100_Curator'] : []
    owner.resources = { ...owner.resources, food: played ? 0 : 1, clay: 2, reed: 1 }
    if (major) {
      owner.improvements.push(major)
      state.availableMajorImprovements = state.availableMajorImprovements.filter(
        (cardId) => cardId !== major,
      )
    }
    if (targetOwner >= 0) {
      const target = major === 'Major_Pottery' ? 'Major_Basket' : 'Major_Pottery'
      state.players[targetOwner]!.improvements.push(target)
      state.availableMajorImprovements = state.availableMajorImprovements.filter(
        (cardId) => cardId !== target,
      )
    }
    session.loadState(state)
    return session
  }

  const playMinor = (session: GameSession) => {
    let response = session.takeAction(0, 'meeting-place')
    for (let guard = 0; guard < 8 && response.state.players[0]!.minorHand.includes(CARD_ID); guard += 1) {
      if (response.interaction.stateId !== 'wait') break
      const card = options(response).find((option) =>
        option.value === CARD_ID || option.value === `minor:${CARD_ID}`)
      const branch = options(response).find((option) => option.value.startsWith('action-improvement-'))
      const next = card ?? branch
      if (!next) break
      response = session.resolveChoice(response.interaction.playerIndex, next.value)
      if (response.interaction.stateId === 'wait'
        && response.interaction.promptKey === 'prompt.selectPayment') {
        const payment = options(response).find((option) => option.value !== 'cancel')
        expect(payment).toBeDefined()
        response = session.resolveChoice(response.interaction.playerIndex, payment!.value)
      }
    }
    return response
  }

  const renovate = (session: GameSession) => {
    let response = session.takeAction(0, 'house-redevelopment')
    for (let guard = 0; guard < 10 && response.interaction.stateId === 'wait'; guard += 1) {
      if (response.interaction.promptKey === 'ui.interactionChooseRenovationTarget') {
        response = session.resolveChoice(response.interaction.playerIndex, 'clay')
        continue
      }
      if (response.interaction.promptKey === 'prompt.selectPayment') {
        const payment = options(response).find((option) => option.value !== 'cancel')
        expect(payment).toBeDefined()
        response = session.resolveChoice(response.interaction.playerIndex, payment!.value)
        continue
      }
      if (response.interaction.request.kind === 'select-trigger'
        && options(response).some((option) =>
          option.value === CARD_ID || option.sourceCard === CARD_ID)) {
        response = resolveTriggerIfPresent(session, response, CARD_ID)
        continue
      }
      break
    }
    return response
  }

  it('D027 S1: one occupation and one food allow Retraining to be played', () => {
    const response = playMinor(setup({ played: false }))

    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.minorPlayed).toContain(CARD_ID)
    expect(response.state.players[0]!.resources.food).toBe(0)
  })

  it('D027 S2: without an occupation Retraining remains unavailable', () => {
    const response = playMinor(setup({ played: false, occupations: 0 }))

    expect(response.state.players[0]!.minorHand).toContain(CARD_ID)
    expect(response.state.players[0]!.minorPlayed).not.toContain(CARD_ID)
    expect(response.state.players[0]!.resources.food).toBe(1)
  })

  it('D027 S5: renovating exchanges Pottery for the available Basketmaker', () => {
    const session = setup({ major: 'Major_Pottery' })
    let response = renovate(session)
    expect(options(response).map((option) => option.value)).toContain('__skip__')
    const accept = options(response).find((option) => option.value !== '__skip__')
    expect(accept).toBeDefined()
    response = session.resolveChoice(response.interaction.playerIndex, accept!.value)

    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.improvements).toContain('Major_Basket')
    expect(response.state.players[0]!.improvements).not.toContain('Major_Pottery')
    expect(response.state.availableMajorImprovements).toContain('Major_Pottery')
  })

  it('D027 S6: no exchange is offered when the target major is unavailable', () => {
    const response = renovate(setup({ major: 'Major_Joinery', targetOwner: 1 }))

    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.houseType).toBe('clay')
    expect(response.state.players[0]!.improvements).toContain('Major_Joinery')
    expect(response.state.players[1]!.improvements).toContain('Major_Pottery')
    expect(JSON.stringify(response.interaction)).not.toContain(CARD_ID)
  })
})

describe('D027 Retraining turn scope', () => {
  const choices = (response: SessionResponse) => response.interaction.stateId === 'wait'
    ? response.interaction.request.options ?? []
    : []

  it('a Trowel renovation in the harvest is outside a turn and offers no swap in the next round', () => {
    const session = createWorkSession({ options: { playerCount: 2 }, configure: state => {
      state.round = 4
      state.currentPlayerIndex = 0
      const p = state.players[0]!
      p.minorPlayed = ['D013_Trowel', CARD_ID]
      p.occupationPlayed = ['A087_Conservator']
      p.improvements = ['Major_Joinery']
      state.availableMajorImprovements = state.availableMajorImprovements.filter(c => c !== 'Major_Joinery')
      Object.assign(p.resources, { stone: 2, reed: 2 })
      p.fields = [{ row: 0, col: 2, stacks: [{ kind: 'grain', remaining: 2 }] }]
      state.players.forEach(q => { q.resources.food = 20; markAllWorkersUsed(state, q) })
    } })
    try {
      let response = session.performRoundEnd()
      let used = false
      for (let i = 0; i < 40 && response.ok && response.interaction.stateId === 'wait'; i++) {
        const interaction = response.interaction
        const at = interaction.playerIndex
        const trowel = interaction.anytimeActions?.find(a => a.sourceCard === 'D013_Trowel')
        if (trowel && !used) { used = true; response = session.takeAnytimeAction(at, trowel.id); continue }
        if (interaction.sourceCard === 'D013_Trowel') {
          response = session.resolveChoice(at, choices(response).find(o => !o.value.startsWith('__'))!.value)
          continue
        }
        if (interaction.request.kind === 'feed') { response = session.resolveChoice(at, 'confirm', { selections: [] }); continue }
        if (interaction.request.kind === 'confirm-player-switch') {
          response = session.resolveChoice(interaction.request.fromPlayerIndex, 'confirm')
          continue
        }
        response = session.resolveChoice(at, choices(response).find(o => o.value.startsWith('__'))?.value ?? 'confirm')
      }
      expect(used).toBe(true)
      expect(response.state.round).toBe(5)
      expect(response.state.players[0]!.houseType).toBe('stone')
      if (response.state.currentPlayerIndex === 1) {
        response = session.takeAction(1, 'forest')
        if (response.interaction.stateId === 'wait' && response.interaction.request.kind === 'confirm-next-player')
          response = session.resolveChoice(response.interaction.request.nextPlayerIndex, 'confirm')
      }
      response = session.takeAction(0, 'grain-seeds')
      expect(response.ok, response.error).toBe(true)
      expect(JSON.stringify(response.interaction)).not.toContain(CARD_ID)
      expect(response.state.players[0]!.improvements).toEqual(['Major_Joinery'])
    } finally {
      session.dispose()
    }
  })
})

describe('ae-negative-33-native', () => {
  const { sessions, traces, save, make, take, finish, ready, fill, purchase, rejectBuy, resource, ownMajor, occupations, renovation } = audit33Native
  afterEach(() => { sessions.splice(0).forEach(s => s.dispose()); traces.splice(0); });
  it("D027 N1 real purchase and actual renovation exchange each workshop at that person-turn end without a new cost", () => { const b = make('D027_Retraining', st => occupations(st.players[0]!, 1), false), bought = purchase(b, 'D027_Retraining'); resource(bought, { food: 99 }); for (const [id, target] of [['Major_Joinery', 'Major_Pottery'], ['Major_Pottery', 'Major_Basket']]) {
      const s = make('D027_Retraining', st => { occupations(st.players[0]!, 1); Object.assign(st.players[0]!.resources, { clay: 2, reed: 1 }); ownMajor(st, id!); }, true, 6), r = renovation(s);
      assert.deepEqual(r.state.players[0]!.improvements, [target]);
      assert.ok(r.state.availableMajorImprovements.includes(id!));
      resource(r, { clay: 0, reed: 0, wood: 0, stone: 0, food: 100 });
      save(`D027-N1-${id}`, { bought, r });
  } });
  it("D027 N2 declining the renovation swap cannot defer it to a later ordinary placement", () => { const s = make('D027_Retraining', st => { Object.assign(st.players[0]!.resources, { clay: 2, reed: 1 }); ownMajor(st, 'Major_Joinery'); }, true, 6), first = renovation(s, 0, false); assert.deepEqual(first.state.players[0]!.improvements, ['Major_Joinery']); fill(s); assert.equal(ready(s).state.currentPlayerIndex, 0); const r = finish(s, take(s, 0, 'grain-seeds'), true, [], 'D027_Retraining'); assert.deepEqual(r.state.players[0]!.improvements, ['Major_Joinery']); save('D027-N2', { first, r }); });
  it("D027 N3 purchase gates hand wrong actor missing source and unavailable target prevent an exchange", () => { for (const mode of ['occupation', 'food']) {
      const s = make('D027_Retraining', st => { occupations(st.players[0]!, mode === 'occupation' ? 0 : 1); st.players[0]!.resources.food = mode === 'food' ? 0 : 100; }, false);
      save(`D027-N3-buy-${mode}`, rejectBuy(s, 'D027_Retraining'));
  } for (const mode of ['hand', 'opponent', 'empty', 'owned']) {
      const a = mode === 'opponent' ? 1 : 0, s = make('D027_Retraining', st => { st.currentPlayerIndex = a; occupations(st.players[0]!,1); Object.assign(st.players[a]!.resources, { clay: 2, reed: 1 }); if (mode !== 'empty')
          ownMajor(st, 'Major_Joinery'); if (mode === 'owned')
          ownMajor(st, 'Major_Pottery', 1); }, mode !== 'hand', 6), r = renovation(s, a, true, 'D027_Retraining');
      assert.equal(r.state.players[0]!.improvements.includes('Major_Pottery'), false);
      save(`D027-N3-${mode}`, r);
  } });
})
