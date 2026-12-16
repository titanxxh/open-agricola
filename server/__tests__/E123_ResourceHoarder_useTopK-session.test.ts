import { CardRegistry as TestCardRegistry } from '../../shared/cards/registry'
import { withActiveRegistry } from '../../shared/cards/active-registry'
import { createOfficialCardRegistry } from '../../shared/cards/__tests__/card-environment'
import { describe, expect, it } from 'vitest'
import { GameSession, type SessionResponse } from '../game/authoritative-session'
import { stabilizeRandomHands } from './_helpers/stabilize-random-hands'
import { getRegisteredCardListeners, executeCardListener } from '../../shared/cards/card-listeners'
import type { CardListenerContext } from '../../shared/cards/card-listeners'
import type { ActionSpace, ComplexCost, CostModifierType, GameState, PlayerState, Resource } from '../../shared/contract/types'
import { payAction } from '../../shared/actions/effects/pay'
import { internalActionDefinitions } from '../../shared/actions'
import { setWorkersAtHome } from '../../shared/domain/player'
import { Engine } from '../../shared/engine/engine'
import { HookDispatcher } from '../../shared/engine/dispatcher'
import { LogStore } from '../../shared/engine/log-store'
import { ActionNode } from '../../shared/engine/nodes'
import { ActionRegistry } from '../../shared/engine/registry'
import { EngineTree } from '../../shared/engine/tree'
import { readCardResourceStats } from '../../shared/cards/helpers/card-state'
import { resolveTriggerIfPresent } from './_helpers/trigger-select'
import { revealRoundSpaces } from './_helpers/session-fixtures'

import '../../shared/cards/E/E123_ResourceHoarder'
import { C014_StrawThatchedRoof } from '../../shared/cards/C/C014_StrawThatchedRoof'

const actionHooks = new ActionHookRegistry()

import { ActionHookRegistry } from '../../shared/actions/hooks'

const CARD_ID = 'E123_ResourceHoarder'
const C014_ID = 'C014_StrawThatchedRoof'

const emptyResources = (): Resource => ({
  wood: 0, clay: 0, reed: 0, stone: 0, food: 0,
  grain: 0, vegetable: 0, sheep: 0, boar: 0, cattle: 0, begging: 0,
})

const createPlayer = (overrides?: Partial<PlayerState>): PlayerState => ({
  id: 'p1', name: 'p1', color: 'red',
  resources: emptyResources(),
  workers: [
    { id: '1', isActive: true, isNewborn: false },
    { id: '2', isActive: true, isNewborn: false },
    { id: '3', isActive: false, isNewborn: false },
    { id: '4', isActive: false, isNewborn: false },
    { id: '5', isActive: false, isNewborn: false },
  ],
  rooms: 2, houseType: 'wood',
  fields: [], fences: 0,
  roomTiles: [{ row: 0, col: 0 }, { row: 0, col: 1 }],
  stableTiles: [],
  improvements: [], minorHand: [], minorPlayed: [],
  occupationHand: [], occupationPlayed: [],houseAnimals: {}, stableAnimals: {},
  pastures: [], fenceSegments: [],
  majorEffects: { wellRounds: 0 }, startPlayer: false,
  activeModifiers: [], cardStates: {},
  ...overrides,
} as PlayerState)

const createSpace = (id: string): ActionSpace => ({
  id,
  nameKey: id,
  descriptionKey: id,
  roundAvailable: 1,
  gainPerRound: {},
  resources: emptyResources(),
  takenBy: [],
  canBeExecutedByPlayer: () => true,
  execute: () => ({ type: 'ok' }),
  resolveChoice: () => ({ type: 'ok' }),
})

const mkState = (player: PlayerState): GameState => ({
  round: 5, roundPhase: 'work', currentPlayerIndex: 0, players: [player],
  actionSpaces: [], log: [],
  roundActionOrder: Array.from({ length: 14 }).map(() => null),
  gameSeed: 1, availableMajorImprovements: [],
  events: [], nextEventSeq: 1,
  futureMeeples: [], pendingFutureMeeples: [],
  gameOver: false, workPhaseObtainedResources: {},
} as GameState)

const findListener = (ruleOwner: TestCardRegistry, id: string) =>
  {
  const lookupRule1 = () => getRegisteredCardListeners().find((l) => l.id === id)!
  return withActiveRegistry(ruleOwner, lookupRule1)
}

const payWithEngine = (ruleOwner: TestCardRegistry,
  state: GameState,
  player: PlayerState,
  cost: ComplexCost,
  pick: (options: NonNullable<ReturnType<Engine['proceed']>['choice']>['options']) => string,
  costType: CostModifierType = 'construct',
) => {
  const registry = new ActionRegistry()
  registry.register(payAction)
  for (const action of internalActionDefinitions) registry.register(action)
  const engine = new Engine({
    tree: new EngineTree(new ActionNode('pay-e123', 'pay', CARD_ID, {
      cost,
      costType,
      optionPrefix: 'pay:e123',
    })),
    registry,
    hooks: new HookDispatcher(actionHooks),
    log: new LogStore(),
  })
  const space = createSpace('pay')
  const first = withActiveRegistry(ruleOwner, () => engine.proceed({ actionHooks, state, player, space }))
  let result
  if (first.type === 'choice') {
    const lookupRule2 = () => result = engine.resolveChoice(pick(first.choice.options), { actionHooks, state, player, space })
    withActiveRegistry(ruleOwner, lookupRule2)
  } else {
    result = first.result ?? { type: 'ok' }
  }
  let done = false
  for (let safety = 0; safety < 10; safety += 1) {
    if (withActiveRegistry(ruleOwner, () => engine.proceed({ actionHooks, state, player, space })).type === 'done') { done = true; break }
  }
  expect(done).toBe(true)
  engine.flushEventTransaction({ state, player, space })
  return result
}

describe('E123_ResourceHoarder use-top-k (reference full)', () => {
  it('N=2 stack [stone, clay]: emits 3 BonusChoice (k=0/1/2)', () => {
    const ruleRegistry = createOfficialCardRegistry()
    const player = createPlayer({
      occupationPlayed: [CARD_ID],
      cardStates: { [CARD_ID]: { stack: ['stone', 'clay'] } },
    })
    const state = mkState(player)
    const listener = findListener(ruleRegistry, 'E123-resource-hoarder-compute-costs')
    const context: CardListenerContext = {
      state, player, space: createSpace('improvement'),
      actionId: 'improvement', phase: 'computeCosts',
    } as CardListenerContext

    const result = withActiveRegistry(ruleRegistry, () => executeCardListener(listener, context))
    expect(result?.bonuses).toBeDefined()
    expect(result!.bonuses!).toHaveLength(1)
    const bonus = result!.bonuses![0]!
    expect(bonus.optional).toBe(true)
    expect(bonus.sources).toEqual([CARD_ID])
    expect(bonus.choices).toBeDefined()
    expect(bonus.choices!).toHaveLength(3)
    expect(bonus.choices![0]!.discount).toEqual({})
    expect(bonus.choices![1]!.discount).toEqual({ clay: 1 })
    expect(bonus.choices![2]!.discount).toEqual({ clay: 1, stone: 1 })
  })

  it('N=3 stack [stone, clay, wood]: emits 4 BonusChoice (k=0..3)', () => {
    const ruleRegistry = createOfficialCardRegistry()
    const player = createPlayer({
      occupationPlayed: [CARD_ID],
      cardStates: { [CARD_ID]: { stack: ['stone', 'clay', 'wood'] } },
    })
    const state = mkState(player)
    const listener = findListener(ruleRegistry, 'E123-resource-hoarder-compute-costs')
    const context: CardListenerContext = {
      state, player, space: createSpace('construct'),
      actionId: 'construct', phase: 'computeCosts',
    } as CardListenerContext

    const result = withActiveRegistry(ruleRegistry, () => executeCardListener(listener, context))
    const bonus = result!.bonuses![0]!
    expect(bonus.choices!).toHaveLength(4)
    expect(bonus.choices![0]!.discount).toEqual({})
    expect(bonus.choices![1]!.discount).toEqual({ wood: 1 })
    expect(bonus.choices![2]!.discount).toEqual({ wood: 1, clay: 1 })
    expect(bonus.choices![3]!.discount).toEqual({ wood: 1, clay: 1, stone: 1 })
  })

  it('N=2 stack [reed, reed]: top 2 same kind doubles up (reed: 2)', () => {
    const ruleRegistry = createOfficialCardRegistry()
    const player = createPlayer({
      occupationPlayed: [CARD_ID],
      cardStates: { [CARD_ID]: { stack: ['reed', 'reed'] } },
    })
    const state = mkState(player)
    const listener = findListener(ruleRegistry, 'E123-resource-hoarder-compute-costs')
    const context: CardListenerContext = {
      state, player, space: createSpace('improvement'),
      actionId: 'improvement', phase: 'computeCosts',
    } as CardListenerContext

    const result = withActiveRegistry(ruleRegistry, () => executeCardListener(listener, context))
    const bonus = result!.bonuses![0]!
    expect(bonus.choices!).toHaveLength(3)
    expect(bonus.choices![0]!.discount).toEqual({})
    expect(bonus.choices![1]!.discount).toEqual({ reed: 1 })
    expect(bonus.choices![2]!.discount).toEqual({ reed: 2 })
  })

  it('after-pay with bonusChoiceIndex k=0: no pop', () => {
    const ruleRegistry = createOfficialCardRegistry()
    const player = createPlayer({
      occupationPlayed: [CARD_ID],
      cardStates: { [CARD_ID]: { stack: ['stone', 'clay'] } },
    })
    const state = mkState(player)
    const listener = findListener(ruleRegistry, 'E123-resource-hoarder-after-pay')
    const context: CardListenerContext = {
      state, player, space: createSpace('improvement'),
      actionId: 'pay', phase: 'after',
      transactionEvents: [{
        type: 'resource.paid',
        resources: {},
        paymentFor: 'construct',
        bonusSources: [CARD_ID],
        bonusChoiceIndex: { [CARD_ID]: 0 },
      }],
    } as CardListenerContext

    withActiveRegistry(ruleRegistry, () => executeCardListener(listener, context))
    expect(player.cardStates[CARD_ID]!.stack).toEqual(['stone', 'clay'])
    expect(state.events).not.toEqual(expect.arrayContaining([
      expect.objectContaining({ type: 'card.stackChanged', sourceCardId: CARD_ID }),
    ]))
  })

  it('after-pay with bonusChoiceIndex k=2: pops top 2', () => {
    const ruleRegistry = createOfficialCardRegistry()
    const player = createPlayer({
      occupationPlayed: [CARD_ID],
      cardStates: { [CARD_ID]: { stack: ['stone', 'clay'] } },
    })
    const state = mkState(player)
    const listener = findListener(ruleRegistry, 'E123-resource-hoarder-after-pay')
    const context: CardListenerContext = {
      state, player, space: createSpace('improvement'),
      actionId: 'pay', phase: 'after',
      transactionEvents: [{
        type: 'resource.paid',
        resources: { wood: 1 },
        paymentFor: 'construct',
        bonusSources: [CARD_ID],
        bonusChoiceIndex: { [CARD_ID]: 2 },
      }],
    } as CardListenerContext

    const result = withActiveRegistry(ruleRegistry, () => executeCardListener(listener, context))
    expect(result?.flow?.type).toBe('seq')
    const children = result?.flow?.type === 'seq' ? result.flow.children : []
    expect(children.filter((child) =>
      child.type === 'leaf' &&
      child.actionId === 'special-effect' &&
      child.params?.kind === 'pop-card-stack-top',
    )).toHaveLength(2)
    expect(player.cardStates[CARD_ID]!.stack).toEqual(['stone', 'clay'])
  })

  it('pay event records k=2 bonusChoiceIndex and payment source details', () => {
    const ruleRegistry = createOfficialCardRegistry()
    const player = createPlayer({
      resources: { ...emptyResources(), wood: 2, clay: 2 },
      occupationPlayed: [CARD_ID],
      cardStates: { [CARD_ID]: { stack: ['wood', 'clay'] } },
    })
    const state = mkState(player)
    const cost: ComplexCost = {
      fee: { wood: 2, clay: 2 },
      bonuses: [{
        sources: [CARD_ID],
        optional: false,
        choices: [
          { discount: {} },
          { discount: { clay: 1 } },
          { discount: { clay: 1, wood: 1 } },
        ],
      }],
    }

    const result = payWithEngine(ruleRegistry, state, player, cost, (options) => {
      const option = options.find((entry) => {
        const paid = (entry.labelParams as { resourcesPaid?: Partial<Resource> } | undefined)?.resourcesPaid
        return paid?.wood === 1 && paid?.clay === 1
      })
      expect(option).toBeDefined()
      return option!.value
    })

    expect(result.type).toBe('ok')
    expect(readCardResourceStats(player, CARD_ID)?.saved).toEqual({ wood: 1, clay: 1 })
    expect(state.events).toEqual(expect.arrayContaining([
      expect.objectContaining({
        type: 'resource.paid',
        sourceCardId: CARD_ID,
        resources: { wood: 1, clay: 1 },
        paymentFor: 'construct',
        bonusSources: [CARD_ID],
        bonusChoiceIndex: { [CARD_ID]: 2 },
        paymentSources: expect.arrayContaining([
          expect.objectContaining({
            from: expect.any(Object),
            resources: expect.any(Object),
          }),
        ]),
      }),
    ]))
  })

  it('renovation pay event keeps bonusChoiceIndex and bonus sources', () => {
    const ruleRegistry = createOfficialCardRegistry()
    const player = createPlayer({
      resources: { ...emptyResources(), clay: 2, reed: 1 },
      occupationPlayed: [CARD_ID],
      cardStates: { [CARD_ID]: { stack: ['clay'] } },
    })
    const state = mkState(player)
    const cost: ComplexCost = {
      fee: { clay: 2, reed: 1 },
      bonuses: [{
        sources: [CARD_ID],
        optional: false,
        choices: [
          { discount: {} },
          { discount: { clay: 1 } },
        ],
      }],
    }

    const result = payWithEngine(ruleRegistry, state, player, cost, (options) => {
      const option = options.find((entry) => {
        const paid = (entry.labelParams as { resourcesPaid?: Partial<Resource> } | undefined)?.resourcesPaid
        return paid?.clay === 1 && paid?.reed === 1
      })
      expect(option).toBeDefined()
      return option!.value
    }, 'renovation')

    expect(result.type).toBe('ok')
    expect(state.events).toEqual(expect.arrayContaining([
      expect.objectContaining({
        type: 'resource.paid',
        sourceCardId: CARD_ID,
        resources: { clay: 1, reed: 1 },
        paymentFor: 'renovation',
        bonusSources: [CARD_ID],
        bonusChoiceIndex: { [CARD_ID]: 1 },
      }),
    ]))
  })

  it('C14 removes reed before E123 can offer its top reed', () => {
    const ruleRegistry = createOfficialCardRegistry()
    const player = createPlayer({
      resources: { ...emptyResources(), clay: 2 },
      occupationPlayed: [CARD_ID],
      minorPlayed: [C014_ID],
      cardStates: { [CARD_ID]: { stack: ['reed'] } },
      activeModifiers: [...(C014_StrawThatchedRoof.impl.modifiers ?? [])],
    })
    const state = mkState(player)
    const listener = findListener(ruleRegistry, 'E123-resource-hoarder-compute-costs')
    const result = withActiveRegistry(ruleRegistry, () => executeCardListener(listener, {
      state,
      player,
      space: createSpace('renovate-house'),
      actionId: 'renovate-house',
      phase: 'computeCosts',
    } as CardListenerContext))
    const cost: ComplexCost = {
      fees: [{ reed: 1 }],
      unitFee: { clay: 1 },
      nb: 2,
      bonuses: result?.bonuses,
    }

    let requestedPaymentChoice = false
    const paymentResult = payWithEngine(ruleRegistry, state, player, cost, () => {
      requestedPaymentChoice = true
      return ''
    }, 'renovation')

    expect(paymentResult.type).toBe('ok')
    expect(requestedPaymentChoice).toBe(false)
    const paid = state.events.find((event) => event.type === 'resource.paid')
    expect(paid).toBeDefined()
    expect(paid?.type === 'resource.paid' ? paid.bonusSources : undefined).toEqual([C014_ID])
    expect(paid?.type === 'resource.paid' ? paid.bonusChoiceIndex : undefined).toBeUndefined()
    expect(player.cardStates[CARD_ID]!.stack).toEqual(['reed'])
  })

  it('session renovation with C14 keeps E123 top reed unused', () => {
    const session = new GameSession(42)
    stabilizeRandomHands(session.state.players)
    const state = session.getState().state
    state.players = state.players.slice(0, 2)
    state.currentPlayerIndex = 0
    state.round = 6

    const player = state.players[0]!
    player.resources = { ...emptyResources(), clay: 2 }
    player.houseType = 'wood'
    player.rooms = 2
    player.roomTiles = [{ row: 0, col: 0 }, { row: 0, col: 1 }]
    player.occupationPlayed = [CARD_ID]
    player.minorPlayed = [C014_ID]
    player.minorHand = ['__test_placeholder__']
    player.occupationHand = ['__test_placeholder__']
    player.cardStates = { [CARD_ID]: { stack: ['stone', 'reed'] } }
    player.activeModifiers = [...(C014_StrawThatchedRoof.impl.modifiers ?? [])]
    setWorkersAtHome(state, player, 2)
    revealRoundSpaces(state, 'house-redevelopment')
    session.loadState(state)

    let resp = session.takeAction(0, 'house-redevelopment')
    expect(resp.ok).toBe(true)
    if (resp.interaction.stateId === 'wait' && resp.interaction.promptKey === 'ui.interactionChooseRenovationTarget') {
      resp = session.resolveChoice(0, 'clay')
    }
    expect(resp.interaction.stateId).toBe('wait')
    if (resp.interaction.stateId !== 'wait') return
    expect(resp.interaction.request.kind).toBe('confirm-next-player')
    expect(resp.state.players[0]).toMatchObject({
      houseType: 'clay',
      resources: { clay: 0, reed: 0 },
      cardStates: { [CARD_ID]: { stack: ['stone', 'reed'] } },
    })
    const paid = resp.state.events.find(
      (event) => event.type === 'resource.paid' && event.paymentFor === 'renovation',
    )
    expect(paid).toBeDefined()
    expect(paid?.type === 'resource.paid' ? paid.bonusSources ?? [] : []).not.toContain(CARD_ID)
    expect(paid?.type === 'resource.paid' ? paid.bonusChoiceIndex : undefined).toBeUndefined()
    expect(resp.state.log.some((entry) =>
      entry.key === 'log.actionDetail' &&
      typeof entry.params?.action === 'string' &&
      entry.params.action.includes('renovate-house'),
    )).toBe(true)
    expect(resp.scores).toHaveLength(2)
  })
})

const setupNativeSession = (round = 1) => {
  const session = new GameSession(123)
  stabilizeRandomHands(session.state.players)
  const state = session.getState().state
  state.players = state.players.slice(0, 2)
  state.currentPlayerIndex = 0
  state.round = round
  state.roundPhase = 'work'
  state.players.forEach((entry, index) => setWorkersAtHome(state, entry, index === 0 ? 2 : 0))
  session.loadState(state)
  return session
}

const chooseE123Payment = (
  session: GameSession,
  response: SessionResponse,
  bonusChoiceIndex: number,
  expectedPaid: Partial<Resource>,
) => {
  if (response.interaction.stateId !== 'wait' || response.interaction.promptKey !== 'prompt.selectPayment') {
    return response
  }
  const option = response.interaction.request.options?.find((entry) => {
    const label = entry.labelParams as {
      resourcesPaid?: Partial<Resource>
      sourceCards?: string[]
    } | undefined
    const preview = entry.effectPreview as { sourceCards?: string[] } | undefined
    const sourceCards = label?.sourceCards ?? preview?.sourceCards ?? []
    const matchesSource = bonusChoiceIndex === 0
      ? !sourceCards.includes(CARD_ID)
      : sourceCards.includes(CARD_ID)
    return matchesSource && Object.entries(expectedPaid).every(
      ([resource, amount]) => (label?.resourcesPaid?.[resource as keyof Resource] ?? 0) === amount,
    )
  })
  expect(
    option,
    JSON.stringify(response.interaction.request.options?.map((entry) => ({
      value: entry.value,
      labelParams: entry.labelParams,
      effectPreview: entry.effectPreview,
    }))),
  ).toBeDefined()
  return session.resolveChoice(0, option!.value)
}

const settleE123Triggers = (session: GameSession, response: SessionResponse) => {
  let current = response
  for (let step = 0; step < 4; step += 1) {
    if (current.interaction.stateId !== 'wait' || current.interaction.request.kind !== 'select-trigger') {
      return current
    }
    current = resolveTriggerIfPresent(session, current, CARD_ID)
  }
  return current
}

const buyFireplace = (
  session: GameSession,
  bonusChoiceIndex?: number,
  expectedPaid: Partial<Resource> = {},
) => {
  let response = session.takeAction(0, 'major-improvement')
  expect(response.ok, response.error).toBe(true)
  if (
    response.interaction.stateId === 'wait'
    && response.interaction.request.options?.some((option) => option.value === 'Major_Fireplace1')
  ) {
    response = session.resolveChoice(0, 'Major_Fireplace1')
  }
  if (bonusChoiceIndex !== undefined) {
    response = chooseE123Payment(session, response, bonusChoiceIndex, expectedPaid)
  }
  return settleE123Triggers(session, response)
}

const e123Payment = (response: SessionResponse, paymentFor: string) =>
  response.state.events.find(
    (event) => event.type === 'resource.paid' && event.paymentFor === paymentFor,
  )

describe('E123 Resource Hoarder native session', () => {
  it('initializes the ordered six-resource stack through a Lessons action', () => {
    const session = setupNativeSession()
    const player = session.state.players[0]!
    player.occupationHand = [CARD_ID]
    session.loadState(session.state)

    let response = session.takeAction(0, 'lessons')
    for (let step = 0; step < 4 && response.state.players[0]!.occupationHand.includes(CARD_ID); step += 1) {
      expect(response.interaction.stateId).toBe('wait')
      if (response.interaction.stateId !== 'wait') break
      const option = response.interaction.request.options?.find(
        (entry) => entry.value === CARD_ID || entry.value.startsWith('flow-'),
      )
      expect(option).toBeDefined()
      response = session.resolveChoice(0, option!.value)
    }

    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.occupationPlayed).toContain(CARD_ID)
    expect(response.state.players[0]!.cardStates[CARD_ID]?.stack).toEqual([
      'stone', 'clay', 'stone', 'reed', 'wood', 'clay',
    ])
  })

  it('uses only the top resource for a room and exposes the next item', () => {
    const session = setupNativeSession()
    const player = session.state.players[0]!
    player.occupationPlayed = [CARD_ID]
    player.cardStates = { [CARD_ID]: { stack: ['reed', 'wood'] } }
    player.resources = { ...emptyResources(), wood: 5, reed: 2 }
    session.loadState(session.state)

    let response = session.takeAction(0, 'farm-expansion')
    expect(response.ok, response.error).toBe(true)
    if (response.interaction.stateId === 'wait') {
      const construct = response.interaction.request.options?.find(
        (option) => option.labelKey === 'actions.construct.name',
      )
      if (construct) response = session.resolveChoice(0, construct.value)
    }
    expect(response.interaction.stateId).toBe('wait')
    if (response.interaction.stateId !== 'wait') return
    expect(response.interaction.request.kind).toBe('farm-select')
    if (response.interaction.request.kind !== 'farm-select') return
    const room = response.interaction.request.farm.selectableTiles[0]!

    response = settleE123Triggers(
      session,
      chooseE123Payment(
        session,
        session.commitSelectionChoice(0, { rooms: [room] }),
        1,
        { wood: 4, reed: 2 },
      ),
    )

    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]).toMatchObject({
      rooms: 3,
      resources: { wood: 1, reed: 0 },
      cardStates: { [CARD_ID]: { stack: ['reed'] } },
    })
    expect(e123Payment(response, 'construct')).toMatchObject({
      bonusSources: [CARD_ID],
      bonusChoiceIndex: { [CARD_ID]: 1 },
    })
  })

  it('aggregates two equal top resources when building a room', () => {
    const session = setupNativeSession()
    const player = session.state.players[0]!
    player.occupationPlayed = [CARD_ID]
    player.cardStates = { [CARD_ID]: { stack: ['wood', 'wood'] } }
    player.resources = { ...emptyResources(), wood: 5, reed: 2 }
    session.loadState(session.state)

    let response = session.takeAction(0, 'farm-expansion')
    if (response.interaction.stateId === 'wait') {
      const construct = response.interaction.request.options?.find(
        (option) => option.labelKey === 'actions.construct.name',
      )
      if (construct) response = session.resolveChoice(0, construct.value)
    }
    expect(response.interaction.stateId).toBe('wait')
    if (response.interaction.stateId !== 'wait' || response.interaction.request.kind !== 'farm-select') return
    const room = response.interaction.request.farm.selectableTiles[0]!
    response = settleE123Triggers(
      session,
      chooseE123Payment(
        session,
        session.commitSelectionChoice(0, { rooms: [room] }),
        2,
        { wood: 3, reed: 2 },
      ),
    )

    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.resources).toMatchObject({ wood: 2, reed: 0 })
    expect(response.state.players[0]!.cardStates[CARD_ID]?.stack).toEqual([])
    expect(e123Payment(response, 'construct')).toMatchObject({
      resources: { wood: 3, reed: 2 },
      bonusSources: [CARD_ID],
      bonusChoiceIndex: { [CARD_ID]: 2 },
    })
  })

  it('uses the entire stack to build a major improvement', () => {
    const session = setupNativeSession()
    const player = session.state.players[0]!
    player.occupationPlayed = [CARD_ID]
    player.cardStates = { [CARD_ID]: { stack: ['clay'] } }
    player.resources = { ...emptyResources(), clay: 2 }
    revealRoundSpaces(session.state, 'major-improvement')
    session.loadState(session.state)

    const response = buyFireplace(session, 1, { clay: 1 })

    expect(response.state.players[0]!.improvements).toContain('Major_Fireplace1')
    expect(response.state.players[0]!.resources.clay).toBe(1)
    expect(response.state.players[0]!.cardStates[CARD_ID]?.stack).toEqual([])
    expect(e123Payment(response, 'major-improvement')).toMatchObject({
      resources: { clay: 1 },
      bonusSources: [CARD_ID],
      bonusChoiceIndex: { [CARD_ID]: 1 },
    })
  })

  it('uses the top resource to renovate', () => {
    const session = setupNativeSession(6)
    const player = session.state.players[0]!
    player.occupationPlayed = [CARD_ID]
    player.cardStates = { [CARD_ID]: { stack: ['clay'] } }
    player.houseType = 'wood'
    player.rooms = 2
    player.roomTiles = [{ row: 0, col: 0 }, { row: 0, col: 1 }]
    player.resources = { ...emptyResources(), clay: 2, reed: 1 }
    session.loadState(session.state)

    let response = session.takeAction(0, 'house-redevelopment')
    expect(response.ok, response.error).toBe(true)
    if (response.interaction.stateId === 'wait' && response.interaction.promptKey === 'ui.interactionChooseRenovationTarget') {
      response = session.resolveChoice(0, 'clay')
    }
    response = settleE123Triggers(
      session,
      chooseE123Payment(session, response, 1, { clay: 1, reed: 1 }),
    )

    expect(response.state.players[0]).toMatchObject({
      houseType: 'clay',
      resources: { clay: 1, reed: 0 },
      cardStates: { [CARD_ID]: { stack: [] } },
    })
    expect(e123Payment(response, 'renovation')).toMatchObject({
      resources: { clay: 1, reed: 1 },
      bonusSources: [CARD_ID],
      bonusChoiceIndex: { [CARD_ID]: 1 },
    })
  })

  it('keeps the stack when k=0 is selected', () => {
    const session = setupNativeSession()
    const player = session.state.players[0]!
    player.occupationPlayed = [CARD_ID]
    player.cardStates = { [CARD_ID]: { stack: ['clay'] } }
    player.resources = { ...emptyResources(), clay: 2 }
    revealRoundSpaces(session.state, 'major-improvement')
    session.loadState(session.state)

    const response = buyFireplace(session, 0, { clay: 2 })

    expect(response.state.players[0]!.improvements).toContain('Major_Fireplace1')
    expect(response.state.players[0]!.resources.clay).toBe(0)
    expect(response.state.players[0]!.cardStates[CARD_ID]?.stack).toEqual(['clay'])
    expect(e123Payment(response, 'major-improvement')).toMatchObject({
      resources: { clay: 2 },
    })
    expect(e123Payment(response, 'major-improvement')).not.toHaveProperty('bonusChoiceIndex')
  })

  it('offers no Resource Hoarder payment when the stack is empty', () => {
    const session = setupNativeSession()
    const player = session.state.players[0]!
    player.occupationPlayed = [CARD_ID]
    player.cardStates = { [CARD_ID]: { stack: [] } }
    player.resources = { ...emptyResources(), clay: 2 }
    revealRoundSpaces(session.state, 'major-improvement')
    session.loadState(session.state)

    const response = buyFireplace(session)
    const payment = e123Payment(response, 'major-improvement')

    expect(response.state.players[0]!.improvements).toContain('Major_Fireplace1')
    expect(response.state.players[0]!.cardStates[CARD_ID]?.stack).toEqual([])
    expect(payment).toBeDefined()
    expect(payment?.type === 'resource.paid' ? payment.bonusSources ?? [] : []).not.toContain(CARD_ID)
    expect(payment?.type === 'resource.paid' ? payment.bonusChoiceIndex : undefined).toBeUndefined()
  })
})
