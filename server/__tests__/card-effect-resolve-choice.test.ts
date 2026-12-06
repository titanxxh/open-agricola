import { describe, expect, it, beforeEach, afterEach } from 'vitest'
import { GameSession } from '../game/authoritative-session'
import { getCardEffect } from '../../shared/cards/card-effects'
import type { CardEffect, ResolveChoiceHandler } from '../../shared/cards/card-effects'
import { Occupation } from '../../shared/cards/registry-display'
import { registerAdHocOccupation } from '../../shared/cards/registry-runtime'
import { setWorkersAtHome } from '../../shared/domain/player'
import type { ActionFlow } from '../../shared/contract/types'
import { requireActiveCardRegistry, withActiveRegistry } from '../../shared/cards/active-registry'
import { createOfficialCardRegistry } from '../../shared/cards/__tests__/card-environment'
import { confirmPlayerSwitch } from './_helpers/pending-confirms'
import { stabilizeRandomHands } from './_helpers/stabilize-random-hands'

const TEST_CARD_ID = '__TEST_RC_CARD__'

const buildTestOnBuyFlow = (): ActionFlow => ({
  type: 'xor',
  children: [
    { type: 'leaf', actionId: 'gain', sourceCard: TEST_CARD_ID, params: { wood: 1 } },
    { type: 'leaf', actionId: 'gain', sourceCard: TEST_CARD_ID, params: { clay: 1 } },
  ],
})

const testCard = new Occupation({
  id: TEST_CARD_ID,
  name: 'Test ResolveChoice Card',
  deck: 'X',
  number: 9999,
  desc: ['Test card for resolveChoice hook smoke test.'],
  cost: {},
  players: '1+',
})

let occupationRegistered = false

beforeEach(() => {
  if (!occupationRegistered) {
    registerAdHocOccupation(testCard)
    occupationRegistered = true
  }
})

const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const makeSession = (effect: CardEffect) => {
  const session = new GameSession(undefined, undefined, { playerCount: 4 })
  sessions.push(session)
  stabilizeRandomHands(session.state.players)
  session.withCtx(() => requireActiveCardRegistry('card-effect-resolve-choice').setEffect(effect))
  const state = session.getState().state
  state.players = state.players.slice(0, 2)
  state.currentPlayerIndex = 0
  state.round = 1
  const player = state.players[0]!
  setWorkersAtHome(state, player, 2)
  player.occupationHand = [TEST_CARD_ID]
  player.resources.food = 10
  state.players[1]!.workersAvailable = 2
  session.loadState(state)
  return session
}

describe('CardEffect.resolveChoice hook', () => {
  it('getCardEffect returns the registered resolveChoice handler', () => {
    const handler: ResolveChoiceHandler = () => undefined
    const registry = createOfficialCardRegistry()
    registry.setEffect({
      id: TEST_CARD_ID,
      onBuy: () => buildTestOnBuyFlow(),
      resolveChoice: handler,
    })
    const effect = withActiveRegistry(registry, () => getCardEffect(TEST_CARD_ID))
    expect(effect?.resolveChoice).toBe(handler)
  })

  it('resolveChoice handler is invoked when a pending choice with matching sourceCard is resolved', () => {
    const activeSession: { current?: GameSession } = {}
    const invocations: { choice: string; ctx: { sourceCard: string } }[] = []

    const effect: CardEffect = {
      id: TEST_CARD_ID,
      onBuy: () => buildTestOnBuyFlow(),
      resolveChoice: (_state, _player, choice, ctx) => {
        if (_state === activeSession.current?.state) invocations.push({ choice, ctx })
      },
    }

    const session = makeSession(effect)
    activeSession.current = session

    let resp = session.takeAction(0, 'lessons')
    expect(resp.ok).toBe(true)
    expect(resp.interaction.stateId).toBe('wait')
    if (resp.interaction.stateId !== 'wait') return

    expect(resp.interaction.sourceCard).toBe(TEST_CARD_ID)

    const xorOption = resp.interaction.request.options[0]
    expect(xorOption).toBeDefined()
    resp = session.resolveChoice(0, xorOption!.value)
    expect(resp.ok).toBe(true)

    expect(invocations.length).toBe(1)
    expect(invocations[0]!.choice).toBe(xorOption!.value)
    expect(invocations[0]!.ctx.sourceCard).toBe(TEST_CARD_ID)
  })

  it('resolveChoice handler that returns a flow causes the flow to be executed', () => {
    const BONUS_FOOD = 5

    const effect: CardEffect = {
      id: TEST_CARD_ID,
      onBuy: () => buildTestOnBuyFlow(),
      resolveChoice: (): ActionFlow => ({
        type: 'leaf',
        actionId: 'gain',
        sourceCard: TEST_CARD_ID,
        params: { food: BONUS_FOOD },
      }),
    }

    const session = makeSession(effect)

    let resp = session.takeAction(0, 'lessons')
    expect(resp.ok).toBe(true)
    expect(resp.interaction.stateId).toBe('wait')
    if (resp.interaction.stateId !== 'wait') return
    expect(resp.interaction.sourceCard).toBe(TEST_CARD_ID)

    const foodBefore = resp.state.players[0]!.resources.food
    const xorOption = resp.interaction.request.options[0]
    expect(xorOption).toBeDefined()

    resp = session.resolveChoice(0, xorOption!.value)
    expect(resp.ok).toBe(true)

    const foodAfter = resp.state.players[0]!.resources.food
    expect(foodAfter).toBeGreaterThanOrEqual(foodBefore + BONUS_FOOD)
  })

  it('resolveChoice follow-up flow inherits targeted pending owner', () => {
    const BONUS_FOOD = 5

    const effect: CardEffect = {
      id: TEST_CARD_ID,
      onBuy: (): ActionFlow => ({
        ...buildTestOnBuyFlow(),
        targetPlayerId: 'p2',
      }),
      resolveChoice: (): ActionFlow => ({
        type: 'leaf',
        actionId: 'gain',
        sourceCard: TEST_CARD_ID,
        params: { food: BONUS_FOOD },
      }),
    }

    const session = makeSession(effect)
    const before = session.getState().state
    const p1FoodBefore = before.players[0]!.resources.food
    const p2FoodBefore = before.players[1]!.resources.food

    let resp = session.takeAction(0, 'lessons')
    expect(resp.ok).toBe(true)
    expect(resp.interaction.stateId).toBe('wait')
    if (resp.interaction.stateId !== 'wait') return
    expect(resp.interaction.request.kind).toBe('confirm-player-switch')

    resp = confirmPlayerSwitch(session)
    expect(resp.ok).toBe(true)
    expect(resp.interaction.stateId).toBe('wait')
    if (resp.interaction.stateId !== 'wait') return
    expect(resp.interaction.playerIndex).toBe(1)
    expect(resp.interaction.sourceCard).toBe(TEST_CARD_ID)

    const xorOption = resp.interaction.request.options[0]
    expect(xorOption).toBeDefined()

    resp = session.resolveChoice(1, xorOption!.value)
    expect(resp.ok).toBe(true)

    expect(resp.state.players[1]!.resources.food).toBe(p2FoodBefore + BONUS_FOOD)
    expect(resp.state.players[0]!.resources.food).toBe(p1FoodBefore)
  })

  it('resolveChoice handler is NOT called when sourceCard does not match', () => {
    const activeSession: { current?: GameSession } = {}
    let handlerCalled = false
    const effect: CardEffect = {
      id: TEST_CARD_ID,
      onBuy: () => buildTestOnBuyFlow(),
      resolveChoice: (state) => {
        if (state === activeSession.current?.state) handlerCalled = true
      },
    }

    const session = makeSession(effect)
    activeSession.current = session
    const resp = session.takeAction(0, 'day-laborer')
    expect(resp.ok).toBe(true)
    expect(resp.interaction.stateId === 'wait' ? resp.interaction.request.kind : resp.interaction.stateId).toBe('confirm-next-player')
    expect(handlerCalled).toBe(false)
  })
})
