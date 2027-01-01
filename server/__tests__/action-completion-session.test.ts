import { describe, expect, it } from 'vitest'
import { GameSession, type SessionResponse } from '../game/authoritative-session'
import type { ActionDefinition, ActionFlow } from '../../shared/contract/types'
import type { CardListenerRegistration } from '../../shared/cards/card-listeners'
import { requireActiveCardRegistry } from '../../shared/cards/active-registry'
import { setWorkersAtHome } from '../../shared/domain/player'
import { payAction } from '../../shared/actions/effects/pay'
import type { ActionRegistry } from '../../shared/engine/registry'
import { deriveCanBeExecutedByFlow, initializeFlowDerivedCanBeExecutedByPlayer } from '../../shared/actions/flow'
import { assertContinueLocked, assertRejectedUnchanged } from './_helpers/session-assertions'


const setup = (flow: ActionFlow, food = 0) => {
  const session = new GameSession(830, undefined, { playerCount: 2, deckIds: ['A', 'B', 'C', 'D', 'E'] })
  for (const player of session.state.players) {
    player.minorHand = ['__test_placeholder__']
    player.occupationHand = ['__test_placeholder__']
    player.minorPlayed = []
    player.occupationPlayed = []
    player.cardStates = {}
    for (const key of Object.keys(player.resources) as Array<keyof typeof player.resources>) player.resources[key] = 0
    setWorkersAtHome(session.state, player, 2)
  }
  session.state.currentPlayerIndex = 0
  session.state.players[0]!.resources.food = food
  const registry = (session as unknown as { registry: ActionRegistry }).registry
  registry.register({ ...payAction, id: 'construct' })
  const action: ActionDefinition = { ...registry.get('forest')!, flow, canBeExecutedByPlayer: () => true }
  registry.register(action)
  Object.assign(session.state.actionSpaces.find((space) => space.id === 'forest')!, action, { takenBy: [] })
  return { session, registry }
}

const before = (session: GameSession, cardId: string, actionId: string, flow: ActionFlow, mandatory = false) => {
  session.state.players[0]!.occupationPlayed.push(cardId)
  const listener: CardListenerRegistration = {
    id: cardId, cardIds: [cardId], actions: [actionId], phases: ['before'], mandatory,
    handler: () => ({ sourceCard: cardId, flow }),
  }
  session.withCtx(() => requireActiveCardRegistry('completion session test').registerListener(listener))
}

const finishChoices = (session: GameSession, response: SessionResponse): SessionResponse => {
  for (let index = 0; index < 20; index += 1) {
    expect(response.ok, response.error).toBe(true)
    if (response.interaction.stateId !== 'wait'
      || (response.interaction.request.kind !== 'choice' && response.interaction.request.kind !== 'select-trigger')) return response
    const option = response.interaction.request.options.find((entry) => !entry.disabled && !['__skip__', '__pass__'].includes(entry.value))
      ?? response.interaction.request.options.find((entry) => !entry.disabled)
    if (!option) throw new Error('no enabled completion choice')
    response = session.resolveChoice(response.interaction.playerIndex, option.value)
  }
  throw new Error('test flow did not finish')
}

const pay = (food: number): ActionFlow => ({ type: 'leaf', actionId: 'construct', params: { cost: { food } } })

describe('action admission and blocked recovery through public Session commands', () => {

  it.each(['or', 'xor'] as const)('restores the %s branch choice when the chosen branch fails in the answering command', type => {
    const { session, registry } = setup({ type, children: [
      { type: 'leaf', actionId: '__recoverably_failed_branch__' },
      { type: 'leaf', actionId: 'gain', params: { wood: 1 } },
    ] })
    registry.register({ ...registry.get('gain')!, id: '__recoverably_failed_branch__',
      canBeExecutedByPlayer: () => true,
      execute: () => ({ type: 'fail', errorKey: 'log.action', recoverable: true }),
    })
    const offered = session.takeAction(0, 'forest')
    expect(offered.interaction.stateId).toBe('wait')
    if (offered.interaction.stateId !== 'wait' || offered.interaction.request.kind !== 'choice') throw new Error('Expected branch choice')
    const [failing, gain] = offered.interaction.request.options
    const rejected = assertRejectedUnchanged(session, () => session.resolveChoice(0, failing!.value))
    expect(rejected.error).toBe('log.action')
    expect(rejected.historyLength).toBe(offered.historyLength)
    const gained = session.resolveChoice(0, gain!.value)
    expect(gained.ok, gained.error).toBe(true)
    expect(gained.state.players[0]!.resources.wood).toBe(1)
    const undone = session.undoAction()
    expect(undone.ok, undone.error).toBe(true)
    expect(undone.state.actionSpaces.find(space => space.id === 'forest')!.takenBy).toEqual([])
    session.dispose()
  })

  it.each(['or', 'xor', 'choice'] as const)('retains prior gain events when a sole mandatory %s step fails recoverably', (type) => {
    const { session, registry } = setup({ type: 'seq', children: [
      { type: 'leaf', actionId: 'gain', params: { food: 1 } },
      type === 'choice' ? { type: 'leaf', actionId: '__failed_branch__' }
        : { type, children: [{ type: 'leaf', actionId: '__failed_branch__' }] },
    ] })
    const fail: ActionDefinition['execute'] = ({ player, eventSink }) => {
      eventSink?.emit({ type: 'resource.moved', resources: { wood: 1 }, from: { kind: 'supply' }, to: { kind: 'player', playerId: player.id }, reason: 'gain' })
      return { type: 'fail', errorKey: 'log.action', recoverable: true }
    }
    registry.register({
      ...registry.get('gain')!, id: '__failed_branch__',
      execute: type === 'choice' ? () => ({ type: 'request', promptKey: 'log.action', request: { kind: 'choice', options: [{ value: 'fail', label: 'Fail' }] } }) : fail,
      resolveChoice: fail,
    })
    const response = session.takeAction(0, 'forest')
    expect(response.interaction.request.kind).toBe('engine-blocked')
    expect(response.state.players[0]!.resources).toMatchObject({ food: 1, wood: 0 })
    const gains = response.state.events.filter((event) => event.type === 'resource.moved' && event.resources.food === 1)
    expect(gains).toHaveLength(1)
    expect(response.state.events.some((event) => event.type === 'resource.moved' && event.resources.wood === 1)).toBe(false)
    const undone = session.undoAction(0)
    expect(undone.state.players[0]!.resources.food).toBe(0)
    expect(undone.state.events.some((event) => event.id === gains[0]!.id)).toBe(false)
    expect(undone.publicEventCancellations?.some((entry) => entry.canceledEventIds.includes(gains[0]!.id))).toBe(true)
  })

  it.each(['direct', 'input', 'composite'] as const)('keeps a hidden draw unpublished when a future required payment is unavailable, continuation=%s', (continuation) => {
    const { session } = setup({ type: 'seq', children: [
      { type: 'leaf', actionId: 'draw-ordinary-cards', sourceCard: '__protected_draw__', actionContext: { cardType: 'occupation', count: 1 } },
      ...(continuation !== 'direct' ? [{ type: 'leaf' as const, actionId: 'plow' }] : []),
      continuation === 'composite' ? { type: 'xor', children: [pay(1)] } : pay(1),
    ] })
    session.state.ordinaryCardDecks.occupation = ['A116_WoodCutter']
    const response = session.takeAction(0, 'forest')
    expect(response.state.players[0]!.occupationHand).toEqual(['__test_placeholder__'])
    expect(response.state.ordinaryCardDecks.occupation).toEqual(['A116_WoodCutter'])
    expect(response.privateEvents).toBeUndefined()
    expect(response.state.actionSpaces.find((space) => space.id === 'forest')!.takenBy).toEqual([])
    expect(response.interaction.request?.kind).not.toBe('engine-blocked')
    expect(session.takeAction(0, 'forest').ok).toBe(false)
  })

  it.each(['paid', 'optional', 'alternative'] as const)('publishes a hidden draw when its %s continuation remains valid', (kind) => {
    const { session } = setup({ type: 'seq', children: [
      { type: 'leaf', actionId: 'draw-ordinary-cards', sourceCard: '__protected_draw__', actionContext: { cardType: 'occupation', count: 1 } },
      kind === 'alternative' ? { type: 'xor', children: [pay(1), { type: 'leaf', actionId: 'gain', params: { wood: 1 } }] }
        : { ...pay(1), optional: kind === 'optional' },
    ] }, kind === 'paid' ? 1 : 0)
    session.state.ordinaryCardDecks.occupation = ['A116_WoodCutter']
    const response = session.takeAction(0, 'forest')
    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.occupationHand).toContain('A116_WoodCutter')
    expect(response.state.ordinaryCardDecks.occupation).toEqual([])
    expect(finishChoices(session, response).interaction.request?.kind).not.toBe('engine-blocked')
  })

  it('rejects a branch that fails after its hidden draw durably, without leaking the card or drawing again', () => {
    const { session, registry } = setup({ type: 'or', children: [
      { type: 'leaf', actionId: '__draw_then_fail__', sourceCard: '__protected_draw__', actionContext: { cardType: 'occupation', count: 1 } },
      { type: 'leaf', actionId: 'gain', params: { wood: 1 } },
    ] })
    const draw = registry.get('draw-ordinary-cards')!
    registry.register({
      ...draw, id: '__draw_then_fail__', canBeExecutedByPlayer: () => true, execute: (context) => {
        draw.execute(context)
        return { type: 'fail', errorKey: 'log.action', recoverable: true }
      },
    })
    session.state.ordinaryCardDecks.occupation = ['A116_WoodCutter', 'A095_Angler']
    const offered = session.takeAction(0, 'forest')
    if (offered.interaction.stateId !== 'wait' || offered.interaction.request.kind !== 'choice') throw new Error('Expected branch choice')
    const [drawing, gain] = offered.interaction.request.options
    const rejected = session.resolveChoice(0, drawing!.value)
    expect(rejected).toMatchObject({ ok: false, error: 'protectedObservationRejected', durableTransition: true })
    expect(rejected.privateEvents).toBeUndefined()
    expect(rejected.historyLength).toBe(offered.historyLength)
    expect(rejected.state.players[0]!.occupationHand).toEqual(['__test_placeholder__'])
    expect(rejected.state.ordinaryCardDecks.occupation).toEqual(['A116_WoodCutter', 'A095_Angler'])
    expect(rejected.interaction).toMatchObject({ stateId: 'wait', request: { kind: 'choice' } })
    const retried = session.resolveChoice(0, drawing!.value)
    expect(retried.ok).toBe(false)
    expect(retried.state.ordinaryCardDecks.occupation).toEqual(['A116_WoodCutter', 'A095_Angler'])
    const gained = session.resolveChoice(0, gain!.value)
    expect(gained.ok, gained.error).toBe(true)
    expect(gained.state.players[0]!.resources.wood).toBe(1)
  })

  it('rejects a retryable answer durably after its hidden draw, without leaking the card or drawing again', () => {
    const { session, registry } = setup({ type: 'leaf', actionId: '__draw_on_answer__', sourceCard: '__protected_draw__', actionContext: { cardType: 'occupation', count: 1 } })
    const draw = registry.get('draw-ordinary-cards')!
    registry.register({
      ...draw, id: '__draw_on_answer__', canBeExecutedByPlayer: () => true,
      execute: () => ({ type: 'request', promptKey: 'log.action', request: { kind: 'choice', options: [{ value: 'draw', label: 'Draw' }, { value: 'pass', label: 'Pass' }] } }),
      resolveChoice: (context, value) => {
        if (value === 'pass') return { type: 'ok' }
        draw.execute(context)
        return { type: 'fail', errorKey: 'log.action', recoverable: true }
      },
    })
    session.state.ordinaryCardDecks.occupation = ['A116_WoodCutter', 'A095_Angler']
    const offered = session.takeAction(0, 'forest')
    expect(offered.interaction).toMatchObject({ stateId: 'wait', request: { kind: 'choice' } })
    const rejected = session.resolveChoice(0, 'draw')
    expect(rejected).toMatchObject({ ok: false, error: 'protectedObservationRejected', durableTransition: true })
    expect(rejected.privateEvents).toBeUndefined()
    expect(rejected.historyLength).toBe(offered.historyLength)
    expect(rejected.state.players[0]!.occupationHand).toEqual(['__test_placeholder__'])
    expect(rejected.state.ordinaryCardDecks.occupation).toEqual(['A116_WoodCutter', 'A095_Angler'])
    const retried = session.resolveChoice(0, 'draw')
    expect(retried.ok).toBe(false)
    expect(retried.state.ordinaryCardDecks.occupation).toEqual(['A116_WoodCutter', 'A095_Angler'])
    expect(session.resolveChoice(0, 'pass').ok).toBe(true)
  })

  it('keeps a hidden draw unpublished when its mandatory continuation is returned after the observation', () => {
    const { session, registry } = setup({ type: 'leaf', actionId: '__draw_then_pay__', sourceCard: '__protected_draw__', actionContext: { cardType: 'occupation', count: 1 } })
    const draw = registry.get('draw-ordinary-cards')!
    registry.register({
      ...draw, id: '__draw_then_pay__', execute: (context) => {
        draw.execute(context)
        return { type: 'flow', flow: pay(1) }
      },
    })
    session.state.ordinaryCardDecks.occupation = ['A116_WoodCutter']
    const response = session.takeAction(0, 'forest')
    expect(response.state.players[0]!.occupationHand).toEqual(['__test_placeholder__'])
    expect(response.state.ordinaryCardDecks.occupation).toEqual(['A116_WoodCutter'])
    expect(response.privateEvents).toBeUndefined()
    expect(response.state.actionSpaces.find((space) => space.id === 'forest')!.takenBy).toEqual([])
  })

  it.each(['or', 'xor'] as const)('rejects stale %s choices after an anytime action and leaves the other branch usable', (type) => {
    const { session } = setup({ type, children: [pay(2), { type: 'leaf', actionId: 'gain', params: { wood: 1 } }] }, 2)
    session.state.players[0]!.occupationPlayed = ['A102_Grocer']
    session.state.players[0]!.cardStates.A102_Grocer = { stack: ['reed', 'wood'] }
    let response = session.takeAction(0, 'forest')
    const [payment, gain] = response.interaction.request.options!
    response = session.takeAnytimeAction(0, 'A102-grocer-anytime')
    expect(response.ok, response.error).toBe(true)
    expect(response.interaction.request.options).toMatchObject([{ value: payment!.value, disabled: true }, { value: gain!.value }])
    assertRejectedUnchanged(session, () => session.resolveChoice(0, payment!.value))
    expect(session.state.players[0]!.resources).toMatchObject({ food: 1, wood: 1 })
    response = session.resolveChoice(0, gain!.value)
    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.resources).toMatchObject({ food: 1, wood: 2 })
    response = session.undoAction(0)
    expect(response.state.players[0]!.resources).toMatchObject({ food: 2, wood: 0 })
    expect(response.state.players[0]!.cardStates.A102_Grocer?.stack).toEqual(['reed', 'wood'])
  })

  it.each(['reed', 'wood'] as const)('offers anytime before a required payment with no before listener, buying %s', (resource) => {
    const flow: ActionFlow = { type: 'seq', children: [pay(1), {
      type: 'leaf', actionId: 'construct', params: { cost: { reed: 1 } },
    }] }
    let { session } = setup(flow, 2)
    session.state.players[0]!.occupationPlayed = ['A102_Grocer']
    session.state.players[0]!.cardStates.A102_Grocer = { stack: [resource] }
    let response = session.takeAction(0, 'forest')
    expect(response.ok, response.error).toBe(true)
    expect(response.interaction).toMatchObject({ promptKey: 'ui.interactionBeforeAnytime', playerIndex: 0 })
    expect(response.state.players[0]!.resources.food).toBe(1)
    expect(response.interaction.anytimeActions.some((action) => action.id === 'A102-grocer-anytime')).toBe(true)
    const state = JSON.parse(JSON.stringify(session.state))
    const cursor = session.createSessionPrivateCursor()
    session = setup(flow).session
    session.loadState(state)
    session.restoreSessionPrivateCursor(cursor)
    expect(session.takeAnytimeAction(1, 'A102-grocer-anytime').ok).toBe(false)
    response = session.takeAnytimeAction(0, 'A102-grocer-anytime')
    expect(response.ok, response.error).toBe(true)
    expect(response.interaction.promptKey).toBe('ui.interactionBeforeAnytime')
    expect(response.state.players[0]!.resources).toMatchObject({ food: 0, [resource]: 1 })
    if (resource === 'wood') assertContinueLocked(session)
    else {
      response = session.resolveChoice(0, 'continue')
      expect(response.ok, response.error).toBe(true)
      expect(response.interaction).toMatchObject({ stateId: 'wait', request: { kind: 'confirm-next-player' } })
      expect(response.state.players[0]!.resources.reed).toBe(0)
      expect(session.undoStep(0).interaction.promptKey).toBe('ui.interactionBeforeAnytime')
    }
    response = session.undoAction(0)
    expect(response.state.players[0]!.resources).toMatchObject({ food: 2, reed: 0, wood: 0 })
    expect(response.state.players[0]!.cardStates.A102_Grocer?.stack).toEqual([resource])
    expect(response.state.actionSpaces.find((space) => space.id === 'forest')!.takenBy).toEqual([])
  })

  it('opens continue when food lets a card before the blocked renovation give the missing reed', () => {
    const fee: ActionFlow = { type: 'leaf', actionId: 'pay', params: { cost: { food: 1 } } }
    const { session } = setup({ type: 'seq', children: [fee, { type: 'leaf', actionId: 'renovate-house' }] }, 1)
    const card = '__food_for_reed__'
    session.state.players[0]!.occupationPlayed.push(card)
    Object.assign(session.state.players[0]!.resources, { grain: 1, clay: 2 })
    session.withCtx(() => requireActiveCardRegistry('completion session test').registerListener({
      id: card, cardIds: [card], actions: ['renovate-house'], phases: ['before'],
      handler: () => ({ sourceCard: card, flow: { type: 'seq', children: [fee, { type: 'leaf', actionId: 'gain', params: { reed: 1 } }] } }),
    }))
    expect(session.takeAction(0, 'forest').ok).toBe(true)
    assertContinueLocked(session)

    const menu = session.takeAnytimeAction(0, 'exchange')
    let response = session.resolveChoice(0, menu.interaction.request.options!.find(option => option.effectPreview?.resourcesPaid?.grain === 1)!.value)
    expect(response.interaction.request).toEqual({ kind: 'choice', options: [{ value: 'continue', labelKey: 'ui.interactionContinue' }] })
    response = finishChoices(session, session.resolveChoice(0, 'continue'))
    expect(response.state.players[0]!.houseType).toBe('clay')
    expect(response.state.players[0]!.resources).toMatchObject({ food: 0, grain: 0, clay: 0, reed: 0 })
  })

  it.each(['a step whose card before it has already run', 'a renovation without a target'] as const)('keeps continue closed for %s', kind => {
    const renovates = kind === 'a renovation without a target'
    const fee: ActionFlow = { type: 'leaf', actionId: 'pay', params: { cost: { food: 1 } } }
    const { session } = setup({ type: 'seq', children: [fee, renovates ? { type: 'leaf', actionId: 'renovate-house' } : pay(1)] }, 1)
    const player = session.state.players[0]!
    player.resources.grain = 1
    if (renovates) player.houseType = 'stone'
    before(session, '__wood_before__', renovates ? 'renovate-house' : 'construct', { type: 'leaf', actionId: 'gain', params: { wood: 1 } }, true)
    expect(session.takeAction(0, 'forest').state.players[0]!.resources).toMatchObject({ food: 0, grain: 1, wood: renovates ? 0 : 1 })
    assertContinueLocked(session)
  })

  it.each(['direct', 'parameterized', 'mutual'] as const)('rejects a %s recursive derived flow without overflowing availability', (kind) => {
    const params = kind === 'parameterized' ? { food: 1 } : undefined
    const { session, registry } = setup({ type: 'leaf', actionId: '__recursive_A__', params })
    const first: ActionDefinition = {
      ...registry.get('forest')!, id: '__recursive_A__', canBeExecutedByPlayer: deriveCanBeExecutedByFlow(),
      flow: { type: 'leaf', actionId: kind === 'mutual' ? '__recursive_B__' : '__recursive_A__', params },
    }
    const second: ActionDefinition = {
      ...first, id: '__recursive_B__', canBeExecutedByPlayer: deriveCanBeExecutedByFlow(),
      flow: { type: 'leaf', actionId: first.id },
    }
    for (const action of [first, second]) registry.register(action)
    for (const action of [first, second]) initializeFlowDerivedCanBeExecutedByPlayer(action, (id) => registry.get(id))
    const forest = session.state.actionSpaces.find((space) => space.id === 'forest')!
    forest.canBeExecutedByPlayer = deriveCanBeExecutedByFlow()
    initializeFlowDerivedCanBeExecutedByPlayer(forest, (id) => registry.get(id))
    expect(session.getActionAvailability(0).forest).toBe(false)
    expect(session.takeAction(0, 'forest').ok).toBe(false)
    expect(forest.takenBy).toEqual([])
    session.withCtx(() => expect(first.canBeExecutedByPlayer.call(forest, session.state, session.state.players[0]!, { actionHooks: session.actionHooks, params })).toBe(false))
  })

  it.each([false, true])('keeps a legal alternative when the replacement ID is unavailable, nested=%s', (nested) => {
    const child: ActionFlow = { type: 'leaf', actionId: 'construct' }
    const { session, registry } = setup(nested ? { type: 'or', children: [child] } : child)
    const forest = session.state.actionSpaces.find((space) => space.id === 'forest')!
    registry.register({ ...registry.get('forest')!, id: 'construct', flow: undefined })
    registry.register({ ...registry.get('construct')!, id: '__review_unavailable__', canBeExecutedByPlayer: () => false })
    forest.canBeExecutedByPlayer = deriveCanBeExecutedByFlow()
    initializeFlowDerivedCanBeExecutedByPlayer(forest, (id) => registry.get(id))
    session.actionHooks.register({
      id: '__review_replace__', actions: ['construct'], phases: ['computeReplace'],
      handler: () => ({ actionId: '__review_unavailable__' }),
    })
    session.state.players[0]!.occupationPlayed = ['__review_alternative__']
    session.withCtx(() => requireActiveCardRegistry('replacement alternative regression').registerListener({
      id: '__review_alternative__', cardIds: ['__review_alternative__'], actions: ['construct'], phases: ['computeReplace'],
      handler: () => ({ decline: true, alternativeFlow: { type: 'leaf', actionId: 'gain', params: { wood: 1 } } }),
    }))
    expect(session.getActionAvailability(0).forest).toBe(true)
    const response = finishChoices(session, session.takeAction(0, 'forest'))
    expect(response.interaction.request?.kind).not.toBe('engine-blocked')
    expect(response.state.players[0]!.resources.wood).toBe(1)
    expect(response.state.actionSpaces.find((space) => space.id === 'forest')!.takenBy).toHaveLength(1)
  })

  it('allows the player to choose the enabling before order and leaves state and private cursor unchanged while querying', () => {
    const { session } = setup({ type: 'seq', children: [pay(1)] })
    before(session, '__completion_B__', 'construct', { type: 'seq', optional: true, children: [
      { type: 'leaf', actionId: 'pay', params: { cost: { wood: 1 } } },
      { type: 'leaf', actionId: 'gain', params: { food: 1 } },
    ] })
    before(session, '__completion_A__', 'construct', { type: 'leaf', actionId: 'gain', params: { wood: 1 }, optional: true })
    const beforeQuery = JSON.stringify({ state: session.state, cursor: session.createSessionPrivateCursor() })
    expect(session.getActionAvailability(0).forest).toBe(true)
    expect(session.getActionAvailability(0).forest).toBe(true)
    expect(JSON.stringify({ state: session.state, cursor: session.createSessionPrivateCursor() })).toBe(beforeQuery)
    const response = finishChoices(session, session.takeAction(0, 'forest'))
    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.resources).toMatchObject({ food: 0, wood: 0 })
    expect(response.state.actionSpaces.find((space) => space.id === 'forest')!.takenBy).toHaveLength(1)
  })

  it('re-evaluates an initially inapplicable before after another trigger, undo, and reconnect', () => {
    const flow: ActionFlow = { type: 'leaf', actionId: 'construct', params: { cost: { food: 1 } } }
    const create = () => {
      const { session } = setup(flow)
      before(session, '__dynamic_A__', 'construct', { type: 'leaf', actionId: 'gain', params: { wood: 1 }, optional: true })
      session.state.players[0]!.occupationPlayed.push('__dynamic_B__')
      session.withCtx(() => requireActiveCardRegistry('dynamic before test').registerListener({
        id: '__dynamic_B__', cardIds: ['__dynamic_B__'], actions: ['construct'], phases: ['before'],
        handler: ({ player }) => player.resources.wood > 0 ? { sourceCard: '__dynamic_B__', flow: {
          type: 'seq', optional: true, children: [
            { type: 'leaf', actionId: 'pay', params: { cost: { wood: 1 } } },
            { type: 'leaf', actionId: 'gain', params: { food: 1 } },
          ],
        } } : undefined,
      }))
      return session
    }
    let session = create()
    let response = session.takeAction(0, 'forest')
    expect(response.interaction.request.options?.some((option) => option.sourceCard === '__dynamic_B__')).toBe(false)
    let acceptValue = ''
    for (let step = 0; step < 4 && response.state.players[0]!.resources.wood === 0; step += 1) {
      acceptValue = response.interaction.request.options!.find((option) => option.sourceCard === '__dynamic_A__' && !['__pass__', '__skip__'].includes(option.value))!.value
      response = session.resolveChoice(0, acceptValue)
    }
    expect(response.state.players[0]!.resources.wood).toBe(1)
    expect(response.interaction.request.options?.some((option) => option.sourceCard === '__dynamic_B__' && !option.disabled)).toBe(true)
    const checkpoint = JSON.stringify({ state: session.state, cursor: session.createSessionPrivateCursor() })
    session.getActionAvailability(0)
    expect(JSON.stringify({ state: session.state, cursor: session.createSessionPrivateCursor() })).toBe(checkpoint)
    const state = JSON.parse(JSON.stringify(session.state))
    const cursor = session.createSessionPrivateCursor()
    session = create()
    session.loadState(state)
    session.restoreSessionPrivateCursor(cursor)
    response = session.undoStep(0)
    expect(response.state.players[0]!.resources.wood).toBe(0)
    response = finishChoices(session, session.resolveChoice(0, acceptValue))
    expect(response.ok, response.error).toBe(true)
    expect(response.interaction.request?.kind).not.toBe('engine-blocked')
    expect(response.state.players[0]!.resources).toMatchObject({ food: 0, wood: 0 })
  })

  it('does not reuse a consumed before activation to pay a larger mandatory cost', () => {
    const { session } = setup({ type: 'seq', children: [pay(2)] })
    before(session, '__completion_once__', 'construct', { type: 'leaf', actionId: 'gain', params: { food: 1 } })
    expect(session.getActionAvailability(0).forest).toBe(true)
    const response = finishChoices(session, session.takeAction(0, 'forest'))
    expect(response.interaction.request.kind).toBe('engine-blocked')
    expect(response.state.players[0]!.resources.food).toBe(1)
    const undone = session.undoAction(0)
    expect(undone.state.players[0]!.resources.food).toBe(0)
    expect(undone.state.actionSpaces.find((space) => space.id === 'forest')!.takenBy).toEqual([])
  })

  it.each(['or', 'xor'] as const)('admits a %s branch whose nested choice has a usable alternative', (type) => {
    const { session } = setup({ type, children: [
      { type: 'seq', children: [{ type: 'xor', children: [pay(2), { type: 'leaf', actionId: 'gain', params: { food: 1 } }] }, pay(1)] },
      { type: 'leaf', actionId: 'gain', params: { wood: 1 } },
    ] })
    const offered = session.takeAction(0, 'forest')
    expect(offered.ok, offered.error).toBe(true)
    expect(offered.interaction.request.options).toHaveLength(2)
    const response = finishChoices(session, session.resolveChoice(0, offered.interaction.request.options![0]!.value))
    expect(response.interaction.request.kind).not.toBe('engine-blocked')
    expect(response.state.players[0]!.resources.food).toBe(0)
  })

  it.each(['or', 'xor'] as const)('keeps an unavailable mandatory %s blocked after consuming the preceding payment', (type) => {
    const { session } = setup({ type: 'seq', children: [pay(1), { type, children: [pay(1)] }] }, 1)
    const response = session.takeAction(0, 'forest')
    expect(response.ok, response.error).toBe(true)
    expect(response.interaction.request.kind).toBe('engine-blocked')
    expect(response.interaction.allowedCommands).toEqual(expect.arrayContaining(['undoStep', 'undoAction']))
    expect(response.state.players[0]!.resources.food).toBe(0)
    expect(session.undoAction(0).state.players[0]!.resources.food).toBe(1)
  })

  it('preserves a positive isDoable listener when the resulting flow can complete', () => {
    const { session, registry } = setup({ type: 'leaf', actionId: 'gain', params: { food: 1 } })
    const cardId = '__completion_is_doable__'
    const space = session.state.actionSpaces.find((entry) => entry.id === 'forest')!
    const action: ActionDefinition = {
      ...registry.get('forest')!,
      flow: undefined,
      canBeExecutedByPlayer: () => false,
      execute: ({ player }) => {
        player.resources.food += 1
        return { type: 'ok' }
      },
    }
    registry.register(action)
    Object.assign(space, action)
    session.state.players[0]!.occupationPlayed.push(cardId)
    session.withCtx(() => requireActiveCardRegistry('completion session test').registerListener({
      id: cardId,
      cardIds: [cardId],
      globalQuery: true,
      phases: ['isDoable'],
      handler: ({ actionId }) => actionId === 'forest' ? { doable: true } : undefined,
    }))

    expect(session.getActionAvailability(0).forest).toBe(true)
    const response = session.takeAction(0, 'forest')
    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.resources.food).toBe(1)
  })

  it('keeps an explicit strict composite predicate as an entry requirement', () => {
    const { session } = setup({ type: 'leaf', actionId: 'gain', params: { food: 1 } })
    const space = session.state.actionSpaces.find((entry) => entry.id === 'forest')!
    space.strictCanExecute = true
    space.canBeExecutedByPlayer = () => false

    expect(session.getActionAvailability(0).forest).toBe(false)
    expect(session.takeAction(0, 'forest').ok).toBe(false)
    expect(space.takenBy).toEqual([])
  })

  it('carries resource consumption between mandatory sequence steps', () => {
    const { session } = setup({ type: 'seq', children: [pay(1), pay(1)] }, 1)
    expect(session.getActionAvailability(0).forest).toBe(true)
    const response = finishChoices(session, session.takeAction(0, 'forest'))
    expect(response.interaction.request.kind).toBe('engine-blocked')
    expect(response.state.players[0]!.resources.food).toBe(0)
    expect(session.undoAction(0).state.players[0]!.resources.food).toBe(1)
  })

  it('includes mandatory before payments even when the original host was initially affordable', () => {
    const { session } = setup({ type: 'seq', children: [pay(1)] }, 1)
    before(session, '__completion_mandatory__', 'construct', pay(1), true)
    expect(session.getActionAvailability(0).forest).toBe(true)
    const response = finishChoices(session, session.takeAction(0, 'forest'))
    expect(response.interaction.request.kind).toBe('engine-blocked')
    expect(response.state.players[0]!.resources.food).toBe(0)
    expect(session.undoAction(0).state.players[0]!.resources.food).toBe(1)
  })

  it('can skip an unaffordable optional step but blocks an unaffordable mandatory step', () => {
    for (const optional of [false, true]) {
      const { session } = setup({ type: 'seq', children: [pay(1), { ...pay(1), optional }] }, 1)
      expect(session.getActionAvailability(0).forest).toBe(true)
      const response = finishChoices(session, session.takeAction(0, 'forest'))
      expect(response.interaction.request.kind === 'engine-blocked').toBe(!optional)
      expect(response.state.players[0]!.resources.food).toBe(0)
    }
  })

  it.each([false, true])('keeps the selection pending after a commit failure and restores placement and its before benefit on undo, reconnect=%s', (reconnect) => {
    let { session, registry } = setup({ type: 'seq', children: [pay(1), { type: 'leaf', actionId: 'plow' }] })
    before(session, '__completion_placement__', 'construct', { type: 'leaf', actionId: 'gain', params: { food: 1 } })
    const workers = JSON.parse(JSON.stringify(session.state.players[0]!.workers))
    const pending = session.takeAction(0, 'forest')
    expect(pending.ok, pending.error).toBe(true)
    if (pending.interaction.stateId !== 'wait' || pending.interaction.request.kind !== 'farm-select'
      || pending.interaction.request.farm.farmType !== 'plow') throw new Error('expected plow selection')
    const tile = pending.interaction.request.farm.selectableTiles[0]!
    if (reconnect) {
      const state = JSON.parse(JSON.stringify(session.state))
      const cursor = session.createSessionPrivateCursor()
      session = new GameSession(830, undefined, { playerCount: 2, deckIds: ['A', 'B', 'C', 'D', 'E'] })
      session.loadState(state)
      session.restoreSessionPrivateCursor(cursor)
      registry = (session as unknown as { registry: ActionRegistry }).registry
    }
    const plow = registry.get('plow')!
    registry.register({ ...plow, resolveChoice: (context, value, payload) => context.state === session.state
      ? { type: 'fail', errorKey: 'log.action' } : plow.resolveChoice!(context, value, payload) })
    const rejected = assertRejectedUnchanged(session, () => session.commitSelectionChoice(0, { tile }))
    expect(rejected.error).toBe('log.action')
    expect(rejected.interaction).toMatchObject({ stateId: 'wait', request: { kind: 'farm-select' } })
    expect(rejected.state.actionSpaces.find((space) => space.id === 'forest')!.takenBy).toHaveLength(1)
    const response = session.undoAction(0)
    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.resources.food).toBe(0)
    expect(response.state.players[0]!.fields).toEqual([])
    expect(response.state.players[0]!.workers).toEqual(workers)
    expect(response.state.actionSpaces.find((space) => space.id === 'forest')!.takenBy).toEqual([])
    expect(response.interaction.stateId).toBe('idle')
    expect(response.publicEventCancellations?.some((entry) => entry.canceledEventIds.length > 0)).toBe(true)
  })
})
