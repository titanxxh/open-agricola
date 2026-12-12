import { beforeEach, describe, expect, it } from 'vitest'
import type {
  ActionDefinition,
  ActionSpace,
  ChoiceDescriptionPreview,
  GameState,
  PlayerState,
} from '../../contract/types'
import { payAction } from '../../actions/effects/pay'
import { gainAction } from '../../actions/effects/gain'
import { bonusVpAction } from '../../actions/effects/bonus-vp'
import { plowAction } from '../../actions/effects/plow'
import { specialEffectAction } from '../../actions/effects/special-effect'
import { ActionRegistry } from '../registry'
import { CardRegistry } from '../../cards/registry'
import { setActiveCardRegistry, requireActiveCardRegistry } from '../../cards/active-registry'
import { Engine } from '../engine'
import { EngineTree } from '../tree'
import { HookDispatcher } from '../dispatcher'
import { LogStore } from '../log-store'
import {
  ActionNode,
  OrNode,
  ParallelNode,
  SequenceNode,
  XorNode,
} from '../nodes'
import { ActionHookRegistry } from '../../actions/hooks'
import {
  buildPhaseTrailingNodes,
  getNodeDescriptionPreview,
  stampBeforeHostNode,
} from '../engine-utils'
import type { CardListenerContext, MatchedCardListener } from '../../cards/card-listeners'

const actionHooks = new ActionHookRegistry()


const createState = () =>
  ({
    round: 1,
    currentPlayerIndex: 0,
    players: [],
    actionSpaces: [],
    log: [],
    roundActionOrder: Array.from({ length: 14 }).map(() => null),
    gameSeed: 1,
    availableMajorImprovements: [],
    futureMeeples: [],
    pendingFutureMeeples: [],
    gameOver: false,
  }) as GameState

const createPlayer = () =>
  ({
    id: 'p1',
    name: 'P1',
    color: 'red',
    resources: {
      wood: 0,
      clay: 0,
      reed: 0,
      stone: 0,
      food: 0,
      grain: 0,
      vegetable: 0,
      sheep: 0,
      boar: 0,
      cattle: 0,
      begging: 0,
    },
    workers: [
      { id: '1', isActive: true, isNewborn: false },
      { id: '2', isActive: true, isNewborn: false },
      { id: '3', isActive: false, isNewborn: false },
      { id: '4', isActive: false, isNewborn: false },
      { id: '5', isActive: false, isNewborn: false },
    ],
    rooms: 2,
    houseType: 'wood',
    fields: [],
    fences: 0,
    roomTiles: [],
    stableTiles: [],
    improvements: [],
    minorHand: [],
    minorPlayed: [],
    occupationHand: [],
    occupationPlayed: [],houseAnimals: {},
    cardStates: {},
    stableAnimals: {},
    pastures: [],
    fenceSegments: [],
      majorEffects: { wellRounds: 0 },
    startPlayer: false,
  }) as PlayerState

const createSpace = (action: ActionDefinition): ActionSpace => ({
  ...action,
  resources: {
    wood: 0,
    clay: 0,
    reed: 0,
    stone: 0,
    food: 0,
    grain: 0,
    vegetable: 0,
    sheep: 0,
    boar: 0,
    cattle: 0,
    begging: 0,
  },
  takenBy: [],
})

const beforeSpace = (spaceId: string, useId?: string) => ({
  type: 'leaf' as const, actionId: 'activate-card',
  params: {
    listenerId: 'space-before', cardId: 'C1', phase: 'before', event: {},
    actionId: spaceId, beforeSpaceId: spaceId, actionSpaceUse: { newPlacement: true, useId },
  },
})

describe('Engine flow nodes', () => {
  beforeEach(() => {
    actionHooks.clear()
  setActiveCardRegistry(new CardRegistry())
  })

  it('dynamic result.flow targetPlayerId scopes only the targeted subtree', () => {
    const p1 = createPlayer()
    const p2 = { ...createPlayer(), id: 'p2', name: 'P2', color: 'blue' as const }
    const state = createState()
    state.players = [p1, p2]

    const triggerAction: ActionDefinition = {
      id: 'trigger-target-flow',
      nameKey: 'test.trigger',
      descriptionKey: 'test.trigger',
      roundAvailable: 1,
      gainPerRound: {},
      canBeExecutedByPlayer: () => true,
      execute: () => ({
        type: 'flow',
        flow: {
          type: 'seq',
          children: [
            {
              type: 'leaf',
              actionId: 'gain',
              params: { food: 1 },
              targetPlayerId: p2.id,
            },
            {
              type: 'leaf',
              actionId: 'gain',
              params: { wood: 1 },
            },
          ],
        },
      }),
    }
    const registry = new ActionRegistry()
    registry.register(triggerAction)
    registry.register(gainAction)
    const space = createSpace(triggerAction)
    const engine = new Engine({
      tree: new EngineTree(new ActionNode('trigger', triggerAction.id)),
      registry,
      hooks: new HookDispatcher(actionHooks),
      log: new LogStore(),
    })

    const playerForNextNode = () => {
      const nodeId = engine.peekNextUnresolvedNodeId()
      const ownerId = nodeId ? engine.getEffectiveOwnerPlayerId(nodeId, p1.id) : p1.id
      return state.players.find((player) => player.id === ownerId) ?? p1
    }

    let step = engine.proceed({ state, player: playerForNextNode(), space })
    let safety = 20
    while (safety-- > 0 && step.type === 'ok') {
      step = engine.proceed({ state, player: playerForNextNode(), space })
    }

    expect(p2.resources.food).toBe(1)
    expect(p2.resources.wood).toBe(0)
    expect(p1.resources.wood).toBe(1)
  })

  it('phase trailing listener activation is emitted as an internal action leaf', () => {
    const p1 = createPlayer()
    const p2 = { ...createPlayer(), id: 'p2', name: 'P2', color: 'blue' as const }
    const state = createState()
    state.players = [p1, p2]

    const registry = new ActionRegistry()
    const engine = new Engine({
      tree: new EngineTree(new ActionNode('trigger', 'gain')),
      registry,
      hooks: new HookDispatcher(actionHooks),
      log: new LogStore(),
    })
    const matched: MatchedCardListener[] = [
      {
        registration: {
          id: 'listener-1',
          cardIds: ['C1'],
          mandatory: true,
          handler: () => undefined,
        },
        cardId: 'C1',
        ownerPlayerId: p1.id,
        ownerCardZone: 'played',
      },
    ]

    const nodes = buildPhaseTrailingNodes(
      engine._internals(),
      matched,
      'after',
      'gain',
      state,
      { foo: 'bar' },
      p2.id,
    )

    expect(nodes).toHaveLength(1)
    const node = nodes[0]
    expect(node).toBeInstanceOf(ActionNode)
    const actionNode = node as ActionNode
    expect(actionNode.actionId).toBe('activate-card')
    expect(actionNode.sourceCard).toBe('C1')
    expect(actionNode.ownerPlayerId).toBe(p1.id)
    expect(actionNode.params).toMatchObject({
      listenerId: 'listener-1',
      cardId: 'C1',
      phase: 'after',
      actionId: 'gain',
      event: { foo: 'bar' },
      ownerPlayerId: p1.id,
      triggerPlayerId: p2.id,
      mandatory: true,
    })
  })

  it('strict mandatory probes include replacement isDoable vetoes', () => {
    const player = createPlayer()
    player.minorPlayed = ['strict-veto-card']
    const state = createState()
    state.players = [player]
    const action: ActionDefinition = {
      id: 'strict-probe-action',
      nameKey: 'test',
      descriptionKey: 'test',
      roundAvailable: 1,
      gainPerRound: {},
      canBeExecutedByPlayer: () => true,
      execute: () => ({ type: 'ok' }),
    }
    const replacement: ActionDefinition = {
      ...action,
      id: 'plow',
    }
    actionHooks.register({
      id: 'strict-probe-replace',
      actions: [action.id],
      phases: ['computeReplace'],
      handler: () => ({ actionId: replacement.id }),
    })
    requireActiveCardRegistry('strict mandatory probe test').registerListener({
      id: 'strict-probe-veto',
      cardIds: ['strict-veto-card'],
      actions: [replacement.id],
      phases: ['isDoable'],
      handler: (context) => context.actionContext?.skipBeforeTriggers === true
        ? { doable: false }
        : undefined,
    })
    const node = new ActionNode('strict-host', action.id)
    node.mandatory = true
    node.beforePhaseResolved = true
    const registry = new ActionRegistry()
    registry.register(action)
    registry.register(replacement)
    const space = createSpace(action)
    const engine = new Engine({
      tree: new EngineTree(node),
      registry,
      hooks: new HookDispatcher(actionHooks),
      log: new LogStore(),
    })

    expect(engine.probeMandatoryContinuations(state, space, player.id)).toEqual([{
      hostId: node.id,
      nodeId: node.id,
      actionId: action.id,
      ownerPlayerId: player.id,
      strictDoable: false,
    }])
  })

  it('strict mandatory probes include replacement alternative isDoable vetoes', () => {
    const player = createPlayer()
    player.minorPlayed = ['strict-alternative-veto-card']
    const state = createState()
    state.players = [player]
    const original: ActionDefinition = {
      id: 'sow',
      nameKey: 'test',
      descriptionKey: 'test',
      roundAvailable: 1,
      gainPerRound: {},
      canBeExecutedByPlayer: () => false,
      execute: () => ({ type: 'ok' }),
    }
    const replacement: ActionDefinition = {
      ...original,
      id: 'plow',
      canBeExecutedByPlayer: () => true,
    }
    requireActiveCardRegistry('strict replacement alternative probe test').registerListener({
      id: 'strict-alternative-replace',
      actions: [original.id],
      phases: ['computeReplace'],
      handler: () => ({
        decline: true,
        alternativeFlow: { type: 'leaf', actionId: replacement.id },
      }),
    })
    requireActiveCardRegistry('strict replacement alternative probe test').registerListener({
      id: 'strict-alternative-veto',
      cardIds: ['strict-alternative-veto-card'],
      actions: [replacement.id],
      phases: ['isDoable'],
      handler: (context) => context.actionContext?.skipBeforeTriggers === true
        ? { doable: false }
        : undefined,
    })
    const node = new ActionNode('strict-alternative-host', original.id)
    node.mandatory = true
    node.beforePhaseResolved = true
    const registry = new ActionRegistry()
    registry.register(original)
    registry.register(replacement)
    const engine = new Engine({
      tree: new EngineTree(node),
      registry,
      hooks: new HookDispatcher(actionHooks),
      log: new LogStore(),
    })

    expect(engine.probeMandatoryContinuations(state, createSpace(original), player.id))
      .toEqual([expect.objectContaining({ strictDoable: false })])
  })

  it.each(['space', 'placement'])('admits only the started %s chain when a flow uses the same space twice', kind => {
    const player = createPlayer()
    const state = createState()
    state.players = [player]
    const space = createSpace({ ...gainAction, id: 'forest' })
    const registry = new ActionRegistry()
    registry.register(space)
    const deps = { registry, hooks: new HookDispatcher(actionHooks), log: new LogStore(), requireRootCompletion: true }
    const uses = ['first', 'later'].flatMap(useId => {
      const before = beforeSpace(space.id, useId)
      const params = kind === 'space' ? before.params
        : { ...before.params, actionId: 'place-farmer', actionSpaceUse: undefined, triggerPlayerId: player.id }
      return [
        { ...before, params },
        { type: 'leaf' as const, actionId: space.id, spaceUse: { newPlacement: true, useId } },
      ]
    })
    const engine = Engine.fromFlow({ type: 'seq', children: uses }, deps, player.id)
    const probe = (target: Engine) => target.probeMandatoryContinuations(state, space, player.id, { handoff: true })
    expect(probe(engine)).toEqual([])
    expect(engine.proceed({ actionHooks, state, player, space }).type).toBe('ok')
    const hosts = probe(engine)
    expect(hosts).toEqual([expect.objectContaining({ actionId: space.id })])
    const retained = Engine.fromFlow({ type: 'seq', children: uses }, deps, player.id)
    retained.restore(JSON.parse(JSON.stringify(engine.snapshot(), (key, value) => key === 'beforeHostNodeId' ? undefined : value)))
    expect(probe(retained)).toEqual(hosts)
  })

  it('admits the space while its first before trigger selection is pending', () => {
    const player = createPlayer()
    player.minorPlayed = ['C1', 'C2']
    const state = createState()
    state.players = [player]
    const space = createSpace({ ...gainAction, id: 'forest' })
    state.actionSpaces = [space]
    const registry = new ActionRegistry()
    registry.register(space)
    registry.register(gainAction)
    const engine = Engine.fromActionSpace(space.id, {
      registry, hooks: new HookDispatcher(actionHooks), log: new LogStore(), requireRootCompletion: true,
    }, player.id)
    const children = player.minorPlayed.map(cardId => {
      const listenerId = 'before-' + cardId
      requireActiveCardRegistry('space triggers').registerListener({
        id: listenerId, cardIds: [cardId], actionSpaces: ['forest'], phases: ['before'],
        handler: () => ({ flow: { type: 'leaf', actionId: 'gain', optional: true, params: { resources: { wood: 1 } } } }),
      })
      const before = beforeSpace(space.id)
      return { ...before, params: { ...before.params, listenerId, cardId, ownerPlayerId: player.id } }
    })
    engine.injectBeforeFlows([{ type: 'parallel', mode: 'trigger-select', children }], { actionHooks, state, player, space })
    expect(engine.peekPendingHost()?.getPending()?.request.kind).toBe('select-trigger')
    const atHandoff = engine.probeMandatoryContinuations(state, space, player.id, { handoff: true })
    expect(atHandoff).toEqual([expect.objectContaining({ actionId: space.id })])
    const activeHostIds = new Set(atHandoff.map(host => host.hostId))
    expect(engine.probeMandatoryContinuations(state, space, player.id, { activeHostIds })).toEqual(atHandoff)
  })

  function standaloneBranch(type: 'or' | 'xor') {
    const player = createPlayer()
    const state = createState()
    state.players = [player]
    const space = createSpace({ ...gainAction, id: 'forest' })
    state.actionSpaces = [space]
    const registry = new ActionRegistry()
    registry.register(space)
    for (const id of ['construct', 'plow', 'gain']) registry.register({ ...gainAction, id, canBeExecutedByPlayer: () => true })
    const deps = { registry, hooks: new HookDispatcher(actionHooks), log: new LogStore(), requireRootCompletion: true }
    requireActiveCardRegistry('branch before').registerListener({
      id: 'before-construct', actions: ['construct'], phases: ['before'],
      handler: () => ({ flow: { type: 'leaf', actionId: 'gain', params: { wood: 1 } } }),
    })
    const engine = Engine.fromFlow({
      type, children: [{ type: 'leaf', actionId: 'construct' }, { type: 'leaf', actionId: 'plow' }],
    }, deps, player.id)
    const context = { state, player, space, actionHooks }
    const prompt = engine.proceed(context)
    if (prompt.type !== 'choice') throw new Error('expected branch choice')
    const [before] = engine.probeMandatoryContinuations(state, space, player.id, {
      protectedObservations: [{ kind: 'random', recipientPlayerIds: [player.id] }],
    })
    if (!before) throw new Error('expected a mandatory branch')
    return { player, state, space, deps, engine, context, prompt, before }
  }

  it.each(['or', 'xor'] as const)('retains a standalone %s host when the chosen action is deferred', type => {
    const { player, state, space, deps, engine, context, prompt, before } = standaloneBranch(type)
    expect(before.hostId).toBe(before.nodeId)
    const branch = prompt.choice.options.find(option => option.value.includes('construct'))!
    expect(engine.resolveChoice(branch.value, context).type).toBe('ok')
    const restored = Engine.fromActionSpace(space.id, deps, player.id)
    restored.restore(engine.snapshot())
    const active = { activeHostIds: new Set([before.hostId]) }
    const probes = restored.probeMandatoryContinuations(state, space, player.id, active)
    expect(probes).toEqual([expect.objectContaining({ hostId: before.hostId, actionId: 'construct' })])
    expect(probes[0]!.nodeId).not.toBe(before.nodeId)
  })

  it('offers Done after one OR branch and gives another accepted branch its own host after restore', () => {
    const { player, state, space, deps, engine, context, prompt, before } = standaloneBranch('or')
    const plow = prompt.choice.options.find(option => option.value.includes('plow'))!
    expect(engine.resolveChoice(plow.value, context).type).toBe('ok')
    const next = engine.proceed(context)
    if (next.type !== 'choice') throw new Error('expected remaining OR options')
    expect(next.choice.options.map(option => option.value)).toContain('__done__')
    const restored = Engine.fromActionSpace(space.id, deps, player.id)
    restored.restore(engine.snapshot())
    const risk = {
      handoff: true, activeHostIds: new Set([before.hostId]),
      protectedObservations: [{ kind: 'random' as const, recipientPlayerIds: [player.id] }],
    }
    expect(restored.probeMandatoryContinuations(state, space, player.id, risk)).toEqual([])
    expect(restored.hasUnstartedMandatoryStep(player.id, player.id)).toBe(false)
    expect(engine.resolveChoice('__done__', context).type).toBe('ok')
    expect(engine.proceed(context).type).toBe('done')
    const construct = next.choice.options.find(option => option.value.includes('construct'))!
    expect(restored.resolveChoice(construct.value, context).type).toBe('ok')
    const probes = restored.probeMandatoryContinuations(state, space, player.id, risk)
    expect(probes).toEqual([expect.objectContaining({ actionId: 'construct' })])
    expect(probes[0]!.hostId).not.toBe(before.hostId)
  })

  it.each(['expansion', 'replacement'] as const)('retains a standalone host through %s and recovery', kind => {
    const player = createPlayer()
    const state = createState()
    state.players = [player]
    const space = createSpace({ ...gainAction, id: 'forest' })
    state.actionSpaces = [space]
    const registry = new ActionRegistry()
    const alternative = { type: 'leaf' as const, actionId: 'plow' }
    registry.register(space)
    registry.register({ ...gainAction, id: 'plow', canBeExecutedByPlayer: () => true })
    registry.register({ ...gainAction, id: 'sow', flow: alternative, canBeExecutedByPlayer: () => true })
    if (kind === 'replacement') {
      requireActiveCardRegistry('standalone replacement').registerListener({
        id: 'replace-sow', actions: ['sow'], phases: ['computeReplace'],
        handler: () => ({ decline: true, alternativeFlow: alternative }),
      })
    }
    const deps = { registry, hooks: new HookDispatcher(actionHooks), log: new LogStore(), requireRootCompletion: true }
    const engine = Engine.fromFlow({ type: 'leaf', actionId: 'sow', expandFlow: true }, deps, player.id)
    const [host] = engine.probeMandatoryContinuations(state, space, player.id, {
      protectedObservations: [{ kind: 'random', recipientPlayerIds: [player.id] }],
    })
    expect(host).toMatchObject({ actionId: 'sow' })
    expect(engine.proceed({ state, player, space, actionHooks }).type).toBe('ok')
    const restored = Engine.fromActionSpace(space.id, deps, player.id)
    restored.restore(engine.snapshot())
    const probes = restored.probeMandatoryContinuations(state, space, player.id, { activeHostIds: new Set([host!.hostId]) })
    expect(probes).toEqual([expect.objectContaining({
      hostId: host!.hostId, actionId: kind === 'expansion' ? 'plow' : 'forest',
    })])
    expect(probes[0]!.nodeId).not.toBe(host!.nodeId)
  })

  it.each(['parallel', 'optional-prefix'] as const)('finds one required entry through %s groups', kind => {
    const player = createPlayer()
    const state = createState()
    state.players = [player]
    const entry = { type: 'leaf' as const, actionId: 'plow' }
    const other = { type: 'leaf' as const, actionId: 'sow' }
    const space = createSpace({
      ...gainAction, id: 'cultivation',
      flow: kind === 'parallel'
        ? { type: 'parallel', children: [entry, other] }
        : { type: 'seq', children: [{ type: 'seq', children: [{ ...other, optional: true }] }, entry, other] },
    })
    const registry = new ActionRegistry()
    for (const action of [space, { ...gainAction, id: entry.actionId }, { ...gainAction, id: other.actionId }]) registry.register(action)
    const deps = { registry, hooks: new HookDispatcher(actionHooks), log: new LogStore(), requireRootCompletion: true }
    const engine = Engine.fromActionSpace(space.id, deps, player.id)
    const context = { actionHooks, state, player, space }
    engine.injectBeforeFlows([beforeSpace(space.id)], context)
    const [host] = engine.probeMandatoryContinuations(state, space, player.id, { handoff: true })
    expect(engine.proceed(context).type).toBe('ok')
    const active = { activeHostIds: new Set([host!.hostId]) }
    expect(engine.probeMandatoryContinuations(state, space, player.id, active))
      .toEqual([expect.objectContaining({ hostId: host!.hostId, actionId: entry.actionId })])
  })

  it.each(['or', 'xor', 'replacement'] as const)(
    'follows only the selected %s entry from a committed space through restore and blocking',
    kind => {
      const player = createPlayer()
      player.resources.food = 1
      const state = createState()
      state.players = [player]
      const entry: ActionDefinition = {
        id: 'plow', nameKey: 'actions.plow.name', descriptionKey: 'actions.plow.description',
        roundAvailable: 1, gainPerRound: {},
        canBeExecutedByPlayer: (_state, owner) => owner.resources.food > 0,
        execute: () => ({ type: 'ok' }),
      }
      const branch: ActionDefinition = {
        ...entry, id: 'sow', flow: { type: 'leaf', actionId: entry.id },
      }
      const first = { type: 'leaf' as const, actionId: branch.id, expandFlow: true }
      const other = { type: 'leaf' as const, actionId: entry.id }
      const space = createSpace({
        ...entry, id: 'cultivation',
        flow: kind === 'replacement' ? other : {
          type: 'seq',
          children: [{ type: kind, children: [first, other] }, other, { ...other, optional: true }],
        },
      })
      if (kind === 'replacement') {
        requireActiveCardRegistry('space replacement').registerListener({
          id: 'replace-space', actionSpaces: ['cultivation'], phases: ['computeReplace'],
          handler: () => ({ decline: true, alternativeFlow: first }),
        })
      }
      const registry = new ActionRegistry()
      for (const action of [entry, branch, space]) registry.register(action)
      const deps = { registry, hooks: new HookDispatcher(actionHooks), log: new LogStore(), requireRootCompletion: true }
      const engine = Engine.fromActionSpace(space.id, deps, player.id)
      const context = { actionHooks, state, player, space }
      expect(engine.probeMandatoryContinuations(state, space, player.id)).toEqual([])
      engine.injectBeforeFlows([beforeSpace(space.id)], context)
      const [host] = engine.probeMandatoryContinuations(state, space, player.id, { handoff: true })
      expect(host).toMatchObject({ actionId: space.id, strictDoable: true })
      const active = { activeHostIds: new Set([host!.hostId]) }
      expect(engine.proceed(context).type).toBe('ok')
      const choice = engine.proceed(context)
      if (choice.type !== 'choice') throw new Error('expected branch choice')
      expect(engine.probeMandatoryContinuations(state, space, player.id, active))
        .toEqual([expect.objectContaining({ hostId: host!.hostId })])
      engine.resolveChoice(choice.choice.options[0]!.value, context)
      expect(engine.probeMandatoryContinuations(state, space, player.id, active))
        .toEqual([expect.objectContaining({ hostId: host!.hostId, actionId: branch.id })])
      expect(engine.proceed(context).type).toBe('ok')
      const restored = Engine.fromActionSpace(space.id, deps, player.id)
      restored.restore(engine.snapshot())
      player.resources.food = 0
      expect(restored.probeMandatoryContinuations(state, space, player.id, active))
        .toEqual([expect.objectContaining({ hostId: host!.hostId, actionId: entry.id, strictDoable: false })])
      expect(restored.proceed(context)).toMatchObject({
        type: 'blocked', continuationHostId: host!.hostId, actionId: entry.id, mandatory: true,
      })
      player.resources.food = 1
      expect(engine.proceed(context).type).toBe('ok')
      expect(engine.probeMandatoryContinuations(state, space, player.id, active)).toEqual([])
    },
  )

  it('single reaction listener stays a direct activation leaf', () => {
    const p1 = createPlayer()
    const state = createState()
    state.players = [p1]

    const registry = new ActionRegistry()
    const engine = new Engine({
      tree: new EngineTree(new ActionNode('trigger', 'gain')),
      registry,
      hooks: new HookDispatcher(actionHooks),
      log: new LogStore(),
    })
    const matched: MatchedCardListener[] = [
      {
        registration: {
          id: 'listener-1',
          cardIds: ['C1'],
          handler: () => undefined,
        },
        cardId: 'C1',
        ownerPlayerId: p1.id,
        ownerCardZone: 'played',
      },
    ]

    const nodes = buildPhaseTrailingNodes(
      engine._internals(),
      matched,
      'after',
      'gain',
      state,
      {},
      p1.id,
    )

    expect(nodes).toHaveLength(1)
    const node = nodes[0]
    expect(node).toBeInstanceOf(ActionNode)
    const child = node as ActionNode
    expect(child.actionId).toBe('activate-card')
    expect(child.sourceCard).toBe('C1')
  })

  it('same-timing reaction listeners are selectable without dispatch opt-in', () => {
    const p1 = createPlayer()
    p1.minorPlayed = ['C1', 'C2']
    const state = createState()
    state.players = [p1]

    const registry = new ActionRegistry()
    const engine = new Engine({
      tree: new EngineTree(new ActionNode('trigger', 'gain')),
      registry,
      hooks: new HookDispatcher(actionHooks),
      log: new LogStore(),
    })
    const matched: MatchedCardListener[] = [
      {
        registration: {
          id: 'listener-1',
          cardIds: ['C1'],
          handler: () => undefined,
        },
        cardId: 'C1',
        ownerPlayerId: p1.id,
        ownerCardZone: 'played',
      },
      {
        registration: {
          id: 'listener-2',
          cardIds: ['C2'],
          handler: () => undefined,
        },
        cardId: 'C2',
        ownerPlayerId: p1.id,
        ownerCardZone: 'played',
      },
    ]

    const nodes = buildPhaseTrailingNodes(
      engine._internals(),
      matched,
      'after',
      'gain',
      state,
      {},
      p1.id,
    )

    expect(nodes).toHaveLength(1)
    const node = nodes[0]
    expect(node).toBeInstanceOf(ParallelNode)
    const parallel = node as ParallelNode
    expect(parallel.mode).toBe('trigger-select')
    expect(parallel.triggerChildren.map((child) => child.cardId)).toEqual(['C1', 'C2'])
    expect(parallel.children).toHaveLength(2)
    expect(parallel.children.every((child) => child instanceof ActionNode)).toBe(true)
  })

  it('stamps every grouped before listener with its host node', () => {
    const p1 = createPlayer()
    p1.minorPlayed = ['C1', 'C2']
    const state = createState()
    state.players = [p1]
    const engine = new Engine({
      tree: new EngineTree(new ActionNode('trigger', 'gain')),
      registry: new ActionRegistry(),
      hooks: new HookDispatcher(actionHooks),
      log: new LogStore(),
    })
    const nodes = buildPhaseTrailingNodes(
      engine._internals(),
      ['C1', 'C2'].map((cardId, index) => ({
        registration: { id: `listener-${index}`, cardIds: [cardId], handler: () => undefined },
        cardId,
        ownerPlayerId: p1.id,
        ownerCardZone: 'played' as const,
      })),
      'before',
      'gain',
      state,
      {},
      p1.id,
    )

    stampBeforeHostNode(nodes[0]!, 'host')

    expect((nodes[0] as ParallelNode).children.map(
      (child) => (child as ActionNode).params.beforeHostNodeId,
    )).toEqual(['host', 'host'])
  })

  it('uses the event source card for grouped global reaction listeners', () => {
    const p1 = createPlayer()
    p1.minorPlayed = ['C2']
    const state = createState()
    state.players = [p1]

    const registry = new ActionRegistry()
    const engine = new Engine({
      tree: new EngineTree(new ActionNode('trigger', 'gain')),
      registry,
      hooks: new HookDispatcher(actionHooks),
      log: new LogStore(),
    })
    const matched: MatchedCardListener[] = [
      {
        registration: {
          id: 'global-source-card-listener',
          handler: () => undefined,
        },
        cardId: '',
        ownerPlayerId: '',
      },
      {
        registration: {
          id: 'listener-2',
          cardIds: ['C2'],
          handler: () => undefined,
        },
        cardId: 'C2',
        ownerPlayerId: p1.id,
        ownerCardZone: 'played',
      },
    ]

    const nodes = buildPhaseTrailingNodes(
      engine._internals(),
      matched,
      'after',
      'gain',
      state,
      { sourceCard: 'B018_GrasslandHarrow' },
      p1.id,
    )

    expect(nodes).toHaveLength(1)
    const parallel = nodes[0] as ParallelNode
    expect(parallel.mode).toBe('trigger-select')
    expect(parallel.triggerChildren.map((child) => child.cardId)).toEqual(['B018_GrasslandHarrow', 'C2'])
    expect((parallel.children[0] as ActionNode).sourceCard).toBe('B018_GrasslandHarrow')
    expect((parallel.children[0] as ActionNode).params.cardId).toBe('B018_GrasslandHarrow')
  })

  it('splits same-timing reaction groups by card owner', () => {
    const p1 = createPlayer()
    p1.minorPlayed = ['OWN_CARD']
    const p2 = { ...createPlayer(), id: 'p2', name: 'P2', color: 'blue' as const, minorPlayed: ['P2_CARD'] }
    const p3 = { ...createPlayer(), id: 'p3', name: 'P3', color: 'green' as const, minorPlayed: ['P3_CARD'] }
    const state = createState()
    state.players = [p1, p2, p3]

    const registry = new ActionRegistry()
    const engine = new Engine({
      tree: new EngineTree(new ActionNode('trigger', 'gain')),
      registry,
      hooks: new HookDispatcher(actionHooks),
      log: new LogStore(),
    })
    const matched: MatchedCardListener[] = [
      {
        registration: {
          id: 'own-listener',
          cardIds: ['OWN_CARD'],
          handler: () => undefined,
        },
        cardId: 'OWN_CARD',
        ownerPlayerId: p1.id,
        ownerCardZone: 'played',
      },
      {
        registration: {
          id: 'p2-listener',
          cardIds: ['P2_CARD'],
          scope: 'opponent',
          handler: () => undefined,
        },
        cardId: 'P2_CARD',
        ownerPlayerId: p2.id,
        ownerCardZone: 'played',
      },
      {
        registration: {
          id: 'p3-listener',
          cardIds: ['P3_CARD'],
          scope: 'opponent',
          handler: () => undefined,
        },
        cardId: 'P3_CARD',
        ownerPlayerId: p3.id,
        ownerCardZone: 'played',
      },
    ]

    const nodes = buildPhaseTrailingNodes(
      engine._internals(),
      matched,
      'after',
      'gain',
      state,
      {},
      p1.id,
    )

    expect(nodes).toHaveLength(3)
    expect(nodes.map((node) => node.ownerPlayerId)).toEqual([p1.id, p2.id, p3.id])
    expect(nodes.every((node) => node instanceof ActionNode)).toBe(true)
  })

  it('previews trigger-select affordability against the child owner', () => {
    const p1 = createPlayer()
    const p2 = { ...createPlayer(), id: 'p2', name: 'P2', color: 'blue' as const }
    p1.resources.food = 0
    p2.resources.food = 1
    p2.minorPlayed = ['OWNER_PAY_CARD', 'OWNER_OTHER_CARD']
    const state = createState()
    state.players = [p1, p2]

    const cardRegistry = new CardRegistry()
    cardRegistry.registerListener({
      id: 'owner-pay-listener',
      actions: ['gain'], phases: ['after'],
      cardIds: ['OWNER_PAY_CARD'],
      handler: () => ({
        flow: { type: 'leaf', actionId: 'pay', params: { food: 1 }, sourceCard: 'OWNER_PAY_CARD' },
      }),
    })
    cardRegistry.registerListener({
      id: 'owner-other-listener',
      actions: ['gain'], phases: ['after'],
      cardIds: ['OWNER_OTHER_CARD'],
      handler: () => ({ extraData: { applicable: true } }),
    })
    setActiveCardRegistry(cardRegistry)

    const children = [
      new ActionNode('activate-owner-pay', 'activate-card', 'OWNER_PAY_CARD', {
        listenerId: 'owner-pay-listener',
        cardId: 'OWNER_PAY_CARD',
        phase: 'after',
        actionId: 'gain',
        event: {},
        triggerPlayerId: p1.id,
        ownerPlayerId: p2.id,
      }),
      new ActionNode('activate-owner-other', 'activate-card', 'OWNER_OTHER_CARD', {
        listenerId: 'owner-other-listener',
        cardId: 'OWNER_OTHER_CARD',
        phase: 'after',
        actionId: 'gain',
        event: {},
        triggerPlayerId: p1.id,
        ownerPlayerId: p2.id,
      }),
    ]
    children.forEach((child) => { child.ownerPlayerId = p2.id })
    const triggerSelect = new ParallelNode('owner-preview-select', children)
    triggerSelect.mode = 'trigger-select'
    triggerSelect.triggerOwnerPlayerId = p1.id
    triggerSelect.ownerPlayerId = p1.id
    triggerSelect.triggerChildren = children.map((child) => ({
      nodeId: child.id,
      cardId: child.sourceCard!,
      listenerId: String(child.params.listenerId),
      mandatory: false,
    }))
    const registry = new ActionRegistry()
    registry.register(payAction)
    const engine = new Engine({
      tree: new EngineTree(triggerSelect),
      registry,
      hooks: new HookDispatcher(actionHooks),
      log: new LogStore(),
    })

    const prompt = engine.proceed({ state, player: p1, space: createSpace(gainAction) })

    expect(prompt.type).toBe('choice')
    if (prompt.type !== 'choice') throw new Error('expected trigger-select choice')
    expect(prompt.choice.options.find((option) => option.sourceCard === 'OWNER_PAY_CARD')?.disabled).not.toBe(true)
  })

  it('disabled trigger-select choice is rejected without resolving the child', () => {
    const p1 = createPlayer()
    p1.minorPlayed = ['C1', 'C2']
    const state = createState()
    state.players = [p1]

    const cardRegistry = new CardRegistry()
    const listener = {
      id: 'listener-1',
      actions: ['gain'], phases: ['after'],
      cardIds: ['C1'],
      handler: () => ({
        flow: { type: 'leaf' as const, actionId: 'pay', params: { cost: { wood: 1 } } },
      }),
    }
    const listener2 = {
      id: 'listener-2',
      actions: ['gain'], phases: ['after'],
      cardIds: ['C2'],
      handler: () => ({ extraData: { applicable: true } }),
    }
    cardRegistry.registerListener(listener)
    cardRegistry.registerListener(listener2)
    setActiveCardRegistry(cardRegistry)

    const registry = new ActionRegistry()
    registry.register(payAction)
    const engineForNodes = new Engine({
      tree: new EngineTree(new ActionNode('trigger', 'gain')),
      registry,
      hooks: new HookDispatcher(actionHooks),
      log: new LogStore(),
    })
    const nodes = buildPhaseTrailingNodes(
      engineForNodes._internals(),
      [
        { registration: listener, cardId: 'C1', ownerPlayerId: p1.id },
        { registration: listener2, cardId: 'C2', ownerPlayerId: p1.id },
      ],
      'after',
      'gain',
      state,
      {},
      p1.id,
    )
    const triggerSelect = nodes[0] as ParallelNode
    const child = triggerSelect.children[0]!
    const engine = new Engine({
      tree: new EngineTree(triggerSelect),
      registry,
      hooks: new HookDispatcher(actionHooks),
      log: new LogStore(),
    })
    const context = { state, player: p1, space: createSpace(gainAction) }

    const prompt = engine.proceed(context)
    expect(prompt.type).toBe('choice')
    if (prompt.type !== 'choice') throw new Error('expected trigger-select choice')
    const disabledOption = prompt.choice.options.find((option) => option.sourceCard === 'C1')
    expect(disabledOption?.disabled).toBe(true)

    const rejected = engine.resolveChoice(disabledOption!.value, context)

    expect(rejected.type).toBe('fail')
    expect(child.getState()).toBe('ready')
  })

  it('after listener activation preserves original trigger player for cross-owner listeners', () => {
    const p1 = createPlayer()
    const p2 = { ...createPlayer(), id: 'p2', name: 'P2', color: 'blue' as const }
    p2.minorPlayed = ['CROSS_AFTER_CARD']
    const state = createState()
    state.players = [p1, p2]

    const seen: Array<{
      playerId?: string
      triggerPlayerId?: string
      ownerPlayerId?: string
      mandatory?: unknown
    }> = []
    const cardRegistry = new CardRegistry()
    cardRegistry.registerListener({
      id: 'cross-owner-after',
      cardIds: ['CROSS_AFTER_CARD'],
      actions: ['collect'],
      phases: ['after'],
      scope: 'any',
      mandatory: true,
      handler: (context: CardListenerContext) => {
        seen.push({
          playerId: context.player.id,
          triggerPlayerId: context.triggerPlayer?.id,
          ownerPlayerId: context.ownerPlayer?.id,
          mandatory: (context as CardListenerContext & { mandatory?: unknown }).mandatory,
        })
        return {}
      },
    })
    setActiveCardRegistry(cardRegistry)

    const triggerAction: ActionDefinition = {
      id: 'collect',
      nameKey: 'test.crossOwnerAfter',
      descriptionKey: 'test.crossOwnerAfter',
      roundAvailable: 1,
      gainPerRound: {},
      canBeExecutedByPlayer: () => true,
      execute: () => ({ type: 'ok' }),
    }
    const registry = new ActionRegistry()
    registry.register(triggerAction)
    const space = createSpace(triggerAction)
    const engine = new Engine({
      tree: new EngineTree(new ActionNode('trigger', triggerAction.id)),
      registry,
      hooks: new HookDispatcher(actionHooks),
      log: new LogStore(),
    })
    const playerForNextNode = () => {
      const nodeId = engine.peekNextUnresolvedNodeId()
      const ownerId = nodeId ? engine.getEffectiveOwnerPlayerId(nodeId, p1.id) : p1.id
      return state.players.find((player) => player.id === ownerId) ?? p1
    }

    let step = engine.proceed({ state, player: playerForNextNode(), space })
    let safety = 10
    while (safety-- > 0 && step.type === 'ok') {
      step = engine.proceed({ state, player: playerForNextNode(), space })
    }

    expect(seen).toEqual([
      {
        playerId: p1.id,
        triggerPlayerId: p1.id,
        ownerPlayerId: p2.id,
        mandatory: true,
      },
    ])
  })

  it('preserves hand owner zone through trigger-select activation', () => {
    const p1 = createPlayer()
    p1.minorHand = ['HAND_SELECT_CARD', 'HAND_SELECT_CARD_2']
    const state = createState()
    state.players = [p1]

    const seen: Array<{
      ownerCardId?: string
      ownerCardZone?: string
      ownerPlayerId?: string
      playerId?: string
    }> = []
    const cardRegistry = new CardRegistry()
    cardRegistry.registerListener({
      id: 'hand-select-after',
      cardIds: ['HAND_SELECT_CARD'],
      zones: ['hand'],
      actions: ['collect'],
      phases: ['after'],
      handler: (context: CardListenerContext) => {
        seen.push({
          ownerCardId: context.ownerCardId,
          ownerCardZone: context.ownerCardZone,
          ownerPlayerId: context.ownerPlayer?.id,
          playerId: context.player.id,
        })
        return { extraData: { applicable: true } }
      },
    })
    cardRegistry.registerListener({
      id: 'hand-select-after-2',
      cardIds: ['HAND_SELECT_CARD_2'],
      zones: ['hand'],
      actions: ['collect'],
      phases: ['after'],
      handler: () => ({ extraData: { applicable: true } }),
    })
    setActiveCardRegistry(cardRegistry)

    const triggerAction: ActionDefinition = {
      id: 'collect',
      nameKey: 'test.handSelect',
      descriptionKey: 'test.handSelect',
      roundAvailable: 1,
      gainPerRound: {},
      canBeExecutedByPlayer: () => true,
      execute: () => ({ type: 'ok' }),
    }
    const registry = new ActionRegistry()
    registry.register(triggerAction)
    const space = createSpace(triggerAction)
    const engine = new Engine({
      tree: new EngineTree(new ActionNode('trigger', triggerAction.id)),
      registry,
      hooks: new HookDispatcher(actionHooks),
      log: new LogStore(),
    })
    const context = () => ({ state, player: p1, space })

    expect(engine.proceed(context()).type).toBe('ok')
    const prompt = engine.proceed(context())
    expect(prompt.type).toBe('choice')
    if (prompt.type !== 'choice') throw new Error('expected trigger-select choice')
    const option = prompt.choice.options.find((candidate) => candidate.sourceCard === 'HAND_SELECT_CARD')
    expect(option).toMatchObject({
      sourceCard: 'HAND_SELECT_CARD',
    })

    const accepted = engine.resolveChoice(option!.value, context())
    expect(accepted.type).toBe('ok')
    expect(engine.proceed(context()).type).toBe('ok')

    expect(seen).toEqual([
      {
        ownerCardId: 'HAND_SELECT_CARD',
        ownerCardZone: 'hand',
        ownerPlayerId: p1.id,
        playerId: p1.id,
      },
      {
        ownerCardId: 'HAND_SELECT_CARD',
        ownerCardZone: 'hand',
        ownerPlayerId: p1.id,
        playerId: p1.id,
      },
      {
        ownerCardId: 'HAND_SELECT_CARD',
        ownerCardZone: 'hand',
        ownerPlayerId: p1.id,
        playerId: p1.id,
      },
    ])
  })

  it('before listener optional flow does not re-trigger the same listener on its child', () => {
    const p1 = createPlayer()
    p1.minorPlayed = ['OPTIONAL_BEFORE_CARD']
    const state = createState()
    state.players = [p1]

    let listenerCalls = 0
    const cardRegistry = new CardRegistry()
    cardRegistry.registerListener({
      id: 'optional-before-flow',
      actions: ['collect', 'gain'],
      cardIds: ['OPTIONAL_BEFORE_CARD'],
      phases: ['before'],
      handler: () => {
        listenerCalls += 1
        if (listenerCalls > 1) return undefined
        return {
          sourceCard: 'OPTIONAL_BEFORE_CARD',
          flow: {
            type: 'leaf',
            actionId: 'gain',
            params: { food: 1 },
            sourceCard: 'OPTIONAL_BEFORE_CARD',
            optional: true,
          },
        }
      },
    })
    setActiveCardRegistry(cardRegistry)

    const triggerAction: ActionDefinition = {
      id: 'collect',
      nameKey: 'test.optionalBefore',
      descriptionKey: 'test.optionalBefore',
      roundAvailable: 1,
      gainPerRound: {},
      canBeExecutedByPlayer: () => true,
      execute: () => ({ type: 'ok' }),
    }
    const registry = new ActionRegistry()
    registry.register(triggerAction)
    registry.register(gainAction)
    const space = createSpace(triggerAction)
    const engine = new Engine({
      tree: new EngineTree(new ActionNode('trigger', triggerAction.id)),
      registry,
      hooks: new HookDispatcher(actionHooks),
      log: new LogStore(),
    })
    const context = () => ({ state, player: p1, space })

    expect(engine.proceed(context()).type).toBe('ok')
    expect(engine.proceed(context()).type).toBe('ok')
    expect(listenerCalls).toBe(1)

    const choiceStep = engine.proceed(context())
    expect(choiceStep.type).toBe('choice')
    if (choiceStep.type !== 'choice') throw new Error('expected optional flow choice')
    const optionalActionId = choiceStep.choice.options.find((option) => option.value !== '__skip__')?.value
    expect(optionalActionId).toBeTruthy()
    const accepted = engine.resolveChoice(optionalActionId!, context())
    expect(accepted.type).toBe('ok')

    const childStep = engine.proceed(context())
    expect(childStep.type).toBe('ok')
    expect(p1.resources.food).toBe(1)
    expect(listenerCalls).toBe(1)
    const activationNodes = engine
      ._internals()
      .tree
      .allNodes()
      .filter((node) => node instanceof ActionNode && node.actionId === 'activate-card')
    expect(activationNodes).toHaveLength(1)
  })

  it('restores suppressed before-listener ids for a pending optional flow', () => {
    const p1 = createPlayer()
    p1.minorPlayed = ['RESTORED_OPTIONAL_BEFORE_CARD']
    const state = createState()
    state.players = [p1]

    let listenerCalls = 0
    const cardRegistry = new CardRegistry()
    cardRegistry.registerListener({
      id: 'restored-optional-before-flow',
      actions: ['collect', 'gain'],
      cardIds: ['RESTORED_OPTIONAL_BEFORE_CARD'],
      phases: ['before'],
      handler: () => {
        listenerCalls += 1
        return {
          sourceCard: 'RESTORED_OPTIONAL_BEFORE_CARD',
          flow: {
            type: 'leaf',
            actionId: 'gain',
            params: { food: 1 },
            sourceCard: 'RESTORED_OPTIONAL_BEFORE_CARD',
            optional: true,
          },
        }
      },
    })
    setActiveCardRegistry(cardRegistry)

    const triggerAction: ActionDefinition = {
      id: 'collect',
      nameKey: 'test.restoredOptionalBefore',
      descriptionKey: 'test.restoredOptionalBefore',
      roundAvailable: 1,
      gainPerRound: {},
      canBeExecutedByPlayer: () => true,
      execute: () => ({ type: 'ok' }),
    }
    const registry = new ActionRegistry()
    registry.register(triggerAction)
    registry.register(gainAction)
    const space = createSpace(triggerAction)
    const engine = new Engine({
      tree: new EngineTree(new ActionNode('trigger', triggerAction.id)),
      registry,
      hooks: new HookDispatcher(actionHooks),
      log: new LogStore(),
    })
    const context = () => ({ state, player: p1, space })

    expect(engine.proceed(context()).type).toBe('ok')
    expect(engine.proceed(context()).type).toBe('ok')
    const choiceStep = engine.proceed(context())
    expect(choiceStep.type).toBe('choice')
    if (choiceStep.type !== 'choice') throw new Error('expected optional flow choice')
    const optionalActionId = choiceStep.choice.options.find((option) => option.value !== '__skip__')?.value
    expect(optionalActionId).toBeTruthy()
    expect(listenerCalls).toBe(1)

    const restored = new Engine({
      tree: new EngineTree(new ActionNode('dummy', triggerAction.id)),
      registry,
      hooks: new HookDispatcher(actionHooks),
      log: new LogStore(),
    })
    restored.restore(engine.snapshot())

    const accepted = restored.resolveChoice(optionalActionId!, context())
    expect(accepted.type).toBe('ok')
    const childStep = restored.proceed(context())
    expect(childStep.type).toBe('ok')
    expect(p1.resources.food).toBe(1)
    expect(listenerCalls).toBe(1)
    const activationNodes = restored
      ._internals()
      .tree
      .allNodes()
      .filter((node) => node instanceof ActionNode && node.actionId === 'activate-card')
    expect(activationNodes).toHaveLength(1)
  })

  it('dynamic result.flow nested targetPlayerId preserves inner owner override', () => {
    const p1 = createPlayer()
    const p2 = { ...createPlayer(), id: 'p2', name: 'P2', color: 'blue' as const }
    const state = createState()
    state.players = [p1, p2]

    const triggerAction: ActionDefinition = {
      id: 'trigger-nested-target-flow',
      nameKey: 'test.triggerNested',
      descriptionKey: 'test.triggerNested',
      roundAvailable: 1,
      gainPerRound: {},
      canBeExecutedByPlayer: () => true,
      execute: () => ({
        type: 'flow',
        flow: {
          type: 'seq',
          targetPlayerId: p2.id,
          children: [
            {
              type: 'leaf',
              actionId: 'gain',
              params: { food: 1 },
            },
            {
              type: 'leaf',
              actionId: 'gain',
              params: { wood: 1 },
              targetPlayerId: p1.id,
            },
          ],
        },
      }),
    }
    const registry = new ActionRegistry()
    registry.register(triggerAction)
    registry.register(gainAction)
    const space = createSpace(triggerAction)
    const engine = new Engine({
      tree: new EngineTree(new ActionNode('trigger', triggerAction.id)),
      registry,
      hooks: new HookDispatcher(actionHooks),
      log: new LogStore(),
    })

    const playerForNextNode = () => {
      const nodeId = engine.peekNextUnresolvedNodeId()
      const ownerId = nodeId ? engine.getEffectiveOwnerPlayerId(nodeId, p1.id) : p1.id
      return state.players.find((player) => player.id === ownerId) ?? p1
    }

    let step = engine.proceed({ state, player: playerForNextNode(), space })
    let safety = 20
    while (safety-- > 0 && step.type === 'ok') {
      step = engine.proceed({ state, player: playerForNextNode(), space })
    }

    expect(p2.resources.food).toBe(1)
    expect(p2.resources.wood).toBe(0)
    expect(p1.resources.wood).toBe(1)
  })

  it('or node removes completed choice and exposes done', () => {
    const buildRooms: ActionDefinition = {
      id: 'build-rooms',
      nameKey: 'actions.construct.name',
      descriptionKey: 'actions.construct.description',
      roundAvailable: 1,
      gainPerRound: {},
      canBeExecutedByPlayer: () => true,
      execute: () => ({
        type: 'request',
        request: { kind: 'choice', options: [{ value: 'confirm', labelKey: 'ui.interactionRoomConfirm' }] },
        promptKey: 'ui.interactionRoomSelect',
      }),
      resolveChoice: () => ({ type: 'ok' }),
    }
    const buildStables: ActionDefinition = {
      id: 'build-stables',
      nameKey: 'actions.stables.name',
      descriptionKey: 'actions.stables.description',
      roundAvailable: 1,
      gainPerRound: {},
      canBeExecutedByPlayer: () => true,
      execute: () => ({ type: 'ok' }),
    }
    const registry = new ActionRegistry()
    registry.register(buildRooms)
    registry.register(buildStables)
    const roomsAction = new ActionNode('action-rooms', buildRooms.id)
    const roomsSeq = new SequenceNode('seq-rooms', [roomsAction])
    const stablesAction = new ActionNode('action-stables', buildStables.id)
    const root = new OrNode('or-root', [roomsSeq, stablesAction])
    const engine = new Engine({
      tree: new EngineTree(root),
      registry,
      hooks: new HookDispatcher(actionHooks),
      log: new LogStore(),
    })
    const state = createState()
    const player = createPlayer()
    const space = createSpace(buildRooms)
    const first = engine.proceed({ state, player, space })
    expect(first.type).toBe('choice')
    if (first.type !== 'choice') return
    const optionIds = first.choice.options.map((opt) => opt.value)
    expect(optionIds).toContain('seq-rooms')
    expect(optionIds).toContain('action-stables')
    const selectRooms = engine.resolveChoice('seq-rooms', { state, player, space })
    expect(selectRooms.type).toBe('request')
    const confirm = engine.resolveChoice('confirm', { state, player, space })
    expect(confirm.type).toBe('ok')
    const next = engine.proceed({ state, player, space })
    expect(next.type).toBe('choice')
    if (next.type !== 'choice') return
    const nextIds = next.choice.options.map((opt) => opt.value)
    expect(nextIds).not.toContain('seq-rooms')
    expect(nextIds).toContain('action-stables')
    expect(nextIds).toContain('__done__')
  })

  it('xor node completes after one action', () => {
    const a: ActionDefinition = {
      id: 'a',
      nameKey: 'actions.bonus-wood.name',
      descriptionKey: 'actions.bonus-wood.description',
      roundAvailable: 1,
      gainPerRound: {},
      canBeExecutedByPlayer: () => true,
      execute: () => ({ type: 'ok' }),
    }
    const b: ActionDefinition = {
      id: 'b',
      nameKey: 'actions.bonus-food.name',
      descriptionKey: 'actions.bonus-food.description',
      roundAvailable: 1,
      gainPerRound: {},
      canBeExecutedByPlayer: () => true,
      execute: () => ({ type: 'ok' }),
    }
    const registry = new ActionRegistry()
    registry.register(a)
    registry.register(b)
    const root = new XorNode('xor-root', [
      new ActionNode('action-a', a.id),
      new ActionNode('action-b', b.id),
    ])
    const engine = new Engine({
      tree: new EngineTree(root),
      registry,
      hooks: new HookDispatcher(actionHooks),
      log: new LogStore(),
    })
    const state = createState()
    const player = createPlayer()
    const space = createSpace(a)
    const first = engine.proceed({ state, player, space })
    expect(first.type).toBe('choice')
    if (first.type !== 'choice') return
    const choiceId = first.choice.options[0]?.value ?? 'action-a'
    engine.resolveChoice(choiceId, { state, player, space })
    const done = engine.proceed({ state, player, space })
    expect(done.type).toBe('done')
  })

  it('xor node completes after a nested choice action resolves', () => {
    const plow: ActionDefinition = {
      id: 'plow',
      nameKey: 'actions.plow.name',
      descriptionKey: 'actions.plow.description',
      roundAvailable: 1,
      gainPerRound: {},
      canBeExecutedByPlayer: () => true,
      execute: () => ({
        type: 'request',
        request: { kind: 'choice', options: [{ value: 'confirm', labelKey: 'ui.interactionPlowConfirm' }] },
        promptKey: 'ui.interactionPlowSelect',
      }),
      resolveChoice: () => ({ type: 'ok' }),
    }
    const skip: ActionDefinition = {
      id: 'skip',
      nameKey: 'actions.set-first-player.name',
      descriptionKey: 'actions.set-first-player.description',
      roundAvailable: 1,
      gainPerRound: {},
      canBeExecutedByPlayer: () => true,
      execute: () => ({ type: 'ok' }),
    }
    const registry = new ActionRegistry()
    registry.register(plow)
    registry.register(skip)
    const plowSeq = new SequenceNode('seq-plow', [
      new ActionNode('action-plow', plow.id),
    ])
    const root = new XorNode('xor-root', [
      plowSeq,
      new ActionNode('action-skip', skip.id),
    ])
    const engine = new Engine({
      tree: new EngineTree(root),
      registry,
      hooks: new HookDispatcher(actionHooks),
      log: new LogStore(),
    })
    const state = createState()
    const player = createPlayer()
    const space = createSpace(plow)

    const first = engine.proceed({ state, player, space })
    expect(first.type).toBe('choice')
    if (first.type !== 'choice') return

    const choosePlow = engine.resolveChoice('seq-plow', { state, player, space })
    expect(choosePlow.type).toBe('request')

    const confirm = engine.resolveChoice('confirm', { state, player, space })
    expect(confirm.type).toBe('ok')

    const done = engine.proceed({ state, player, space })
    expect(done.type).toBe('done')
  })

  it('xor node prefers custom choice labels from flow leaves', () => {
    const a: ActionDefinition = {
      id: 'a',
      nameKey: 'actions.bonus-wood.name',
      descriptionKey: 'actions.bonus-wood.description',
      roundAvailable: 1,
      gainPerRound: {},
      canBeExecutedByPlayer: () => true,
      execute: () => ({ type: 'ok' }),
    }
    const registry = new ActionRegistry()
    registry.register(a)
    const root = new XorNode('xor-root', [
      new ActionNode('action-a', a.id, undefined, undefined, 'ui.customChoice', { count: 2 }),
    ])
    const engine = new Engine({
      tree: new EngineTree(root),
      registry,
      hooks: new HookDispatcher(actionHooks),
      log: new LogStore(),
    })
    const state = createState()
    const player = createPlayer()
    const space = createSpace(a)

    const first = engine.proceed({ state, player, space })
    expect(first.type).toBe('choice')
    if (first.type !== 'choice') return
    expect(first.choice.options[0]).toMatchObject({
      value: 'action-a',
      labelKey: 'ui.customChoice',
      labelParams: { count: 2 },
      descriptionPreview: {
        kind: 'action',
        labelKey: 'ui.customChoice',
        labelParams: { count: 2 },
      },
    })
  })

  it('sequence node runs actions in order', () => {
    const a: ActionDefinition = {
      id: 'a',
      nameKey: 'actions.bonus-wood.name',
      descriptionKey: 'actions.bonus-wood.description',
      roundAvailable: 1,
      gainPerRound: {},
      canBeExecutedByPlayer: () => true,
      execute: () => ({ type: 'ok' }),
    }
    const b: ActionDefinition = {
      id: 'b',
      nameKey: 'actions.bonus-food.name',
      descriptionKey: 'actions.bonus-food.description',
      roundAvailable: 1,
      gainPerRound: {},
      canBeExecutedByPlayer: () => true,
      execute: () => ({ type: 'ok' }),
    }
    const registry = new ActionRegistry()
    registry.register(a)
    registry.register(b)
    const root = new SequenceNode('seq-root', [
      new ActionNode('action-a', a.id),
      new ActionNode('action-b', b.id),
    ])
    const engine = new Engine({
      tree: new EngineTree(root),
      registry,
      hooks: new HookDispatcher(actionHooks),
      log: new LogStore(),
    })
    const state = createState()
    const player = createPlayer()
    const space = createSpace(a)
    expect(engine.proceed({ state, player, space }).type).toBe('ok')
    expect(engine.proceed({ state, player, space }).type).toBe('ok')
    expect(engine.proceed({ state, player, space }).type).toBe('done')
  })

  it('parallel node resolves after all children', () => {
    const a: ActionDefinition = {
      id: 'a',
      nameKey: 'actions.bonus-wood.name',
      descriptionKey: 'actions.bonus-wood.description',
      roundAvailable: 1,
      gainPerRound: {},
      canBeExecutedByPlayer: () => true,
      execute: () => ({ type: 'ok' }),
    }
    const b: ActionDefinition = {
      id: 'b',
      nameKey: 'actions.bonus-food.name',
      descriptionKey: 'actions.bonus-food.description',
      roundAvailable: 1,
      gainPerRound: {},
      canBeExecutedByPlayer: () => true,
      execute: () => ({ type: 'ok' }),
    }
    const registry = new ActionRegistry()
    registry.register(a)
    registry.register(b)
    const root = new ParallelNode('par-root', [
      new ActionNode('action-a', a.id),
      new ActionNode('action-b', b.id),
    ])
    const engine = new Engine({
      tree: new EngineTree(root),
      registry,
      hooks: new HookDispatcher(actionHooks),
      log: new LogStore(),
    })
    const state = createState()
    const player = createPlayer()
    const space = createSpace(a)
    expect(engine.proceed({ state, player, space }).type).toBe('ok')
    expect(engine.proceed({ state, player, space }).type).toBe('ok')
    expect(engine.proceed({ state, player, space }).type).toBe('done')
  })

  it('computeReplace chain uses latest action id', () => {
    const events: string[] = []
    const a: ActionDefinition = {
      id: 'a',
      nameKey: 'actions.bonus-wood.name',
      descriptionKey: 'actions.bonus-wood.description',
      roundAvailable: 1,
      gainPerRound: {},
      canBeExecutedByPlayer: () => true,
      execute: () => {
        events.push('a')
        return { type: 'ok' }
      },
    }
    const b: ActionDefinition = {
      id: 'b',
      nameKey: 'actions.bonus-food.name',
      descriptionKey: 'actions.bonus-food.description',
      roundAvailable: 1,
      gainPerRound: {},
      canBeExecutedByPlayer: () => true,
      execute: () => {
        events.push('b')
        return { type: 'ok' }
      },
    }
    const c: ActionDefinition = {
      id: 'c',
      nameKey: 'actions.bonus-food.name',
      descriptionKey: 'actions.bonus-food.description',
      roundAvailable: 1,
      gainPerRound: {},
      canBeExecutedByPlayer: () => true,
      execute: () => {
        events.push('c')
        return { type: 'ok' }
      },
    }
    actionHooks.register({
      id: 'replace-a-to-b',
      actions: ['a'],
      phases: ['computeReplace'],
      handler: () => ({ actionId: 'b' }),
    })
    actionHooks.register({
      id: 'replace-b-to-c',
      actions: ['b'],
      phases: ['computeReplace'],
      handler: () => ({ actionId: 'c' }),
    })
    const registry = new ActionRegistry()
    registry.register(a)
    registry.register(b)
    registry.register(c)
    const engine = new Engine({
      tree: new EngineTree(new ActionNode('action-a', 'a')),
      registry,
      hooks: new HookDispatcher(actionHooks),
      log: new LogStore(),
    })
    const state = createState()
    const player = createPlayer()
    const space = createSpace(a)
    const result = engine.proceed({ state, player, space })
    expect(result.type).toBe('ok')
    expect(events).toEqual(['c'])
  })

  it('computeReplace chain stops when no further match', () => {
    const events: string[] = []
    const a: ActionDefinition = {
      id: 'a',
      nameKey: 'actions.bonus-wood.name',
      descriptionKey: 'actions.bonus-wood.description',
      roundAvailable: 1,
      gainPerRound: {},
      canBeExecutedByPlayer: () => true,
      execute: () => {
        events.push('a')
        return { type: 'ok' }
      },
    }
    const b: ActionDefinition = {
      id: 'b',
      nameKey: 'actions.bonus-food.name',
      descriptionKey: 'actions.bonus-food.description',
      roundAvailable: 1,
      gainPerRound: {},
      canBeExecutedByPlayer: () => true,
      execute: () => {
        events.push('b')
        return { type: 'ok' }
      },
    }
    actionHooks.register({
      id: 'replace-a-to-b',
      actions: ['a'],
      phases: ['computeReplace'],
      handler: () => ({ actionId: 'b' }),
    })
    actionHooks.register({
      id: 'replace-c-to-a',
      actions: ['c'],
      phases: ['computeReplace'],
      handler: () => ({ actionId: 'a' }),
    })
    const registry = new ActionRegistry()
    registry.register(a)
    registry.register(b)
    const engine = new Engine({
      tree: new EngineTree(new ActionNode('action-a', 'a')),
      registry,
      hooks: new HookDispatcher(actionHooks),
      log: new LogStore(),
    })
    const state = createState()
    const player = createPlayer()
    const space = createSpace(a)
    const result = engine.proceed({ state, player, space })
    expect(result.type).toBe('ok')
    expect(events).toEqual(['b'])
  })

  it('computeReplace and isDoable stay consistent', () => {
    const a: ActionDefinition = {
      id: 'a',
      nameKey: 'actions.bonus-wood.name',
      descriptionKey: 'actions.bonus-wood.description',
      roundAvailable: 1,
      gainPerRound: {},
      canBeExecutedByPlayer: () => true,
      execute: () => ({ type: 'ok' }),
    }
    const blocked: ActionDefinition = {
      id: 'blocked',
      nameKey: 'actions.bonus-food.name',
      descriptionKey: 'actions.bonus-food.description',
      roundAvailable: 1,
      gainPerRound: {},
      canBeExecutedByPlayer: () => false,
      execute: () => ({ type: 'ok' }),
    }
    actionHooks.register({
      id: 'replace-a-to-blocked',
      actions: ['a'],
      phases: ['computeReplace'],
      handler: () => ({ actionId: 'blocked' }),
    })
    const registry = new ActionRegistry()
    registry.register(a)
    registry.register(blocked)
    const engine = new Engine({
      tree: new EngineTree(new ActionNode('action-a', 'a')),
      registry,
      hooks: new HookDispatcher(actionHooks),
      log: new LogStore(),
    })
    const state = createState()
    const player = createPlayer()
    const space = createSpace(a)
    const result = engine.proceed({ state, player, space })
    expect(result.type).toBe('blocked')
  })

  it('computeReplace decline offers xor between replacement and original action', () => {
    const events: string[] = []
    const original: ActionDefinition = {
      id: 'sow',
      nameKey: 'actions.construct.name',
      descriptionKey: 'actions.construct.description',
      roundAvailable: 1,
      gainPerRound: {},
      canBeExecutedByPlayer: () => true,
      execute: () => {
        events.push('original')
        return { type: 'ok' }
      },
    }
    const replacement: ActionDefinition = {
      id: 'replacement',
      nameKey: 'actions.place-farmer.name',
      descriptionKey: 'actions.place-farmer.description',
      roundAvailable: 1,
      gainPerRound: {},
      canBeExecutedByPlayer: () => true,
      execute: () => {
        events.push('replacement')
        return { type: 'ok' }
      },
    }
    requireActiveCardRegistry('engine-flow').registerListener({
      id: 'offer-replacement',
      actions: ['sow'],
      phases: ['computeReplace'],
      handler: (hookContext) => {
        if (hookContext.actionContext?.checkedReplaceAction === true) return
        return {
          decline: true,
          alternativeFlow: {
            type: 'leaf',
            actionId: 'replacement',
            choiceLabelKey: 'ui.interactionLazySowmanPlace',
          },
        }
      },
    })
    const registry = new ActionRegistry()
    registry.register(original)
    registry.register(replacement)
    const engine = new Engine({
      tree: new EngineTree(new ActionNode('action-original', 'sow')),
      registry,
      hooks: new HookDispatcher(actionHooks),
      log: new LogStore(),
    })
    const state = createState()
    const player = createPlayer()
    const space = createSpace(original)

    expect(engine.proceed({ state, player, space }).type).toBe('ok')
    const choiceStep = engine.proceed({ state, player, space })
    expect(choiceStep.type).toBe('choice')
    if (choiceStep.type !== 'choice') return
    expect(choiceStep.choice.options.map((option) => option.labelKey)).toEqual([
      'ui.interactionLazySowmanPlace',
      'ui.interactionDoNotReplace',
    ])

    const originalOption = choiceStep.choice.options.find(
      (option) => option.labelKey === 'ui.interactionDoNotReplace',
    )
    expect(originalOption).toBeDefined()

    const result = engine.resolveChoice(originalOption!.value, { state, player, space })
    expect(result.type).toBe('ok')
    expect(events).toEqual(['original'])
  })

  it('keeps every computeReplace alternative with branch-local recursion guards', () => {
    const events: string[] = []
    const original: ActionDefinition = {
      id: 'sow',
      nameKey: 'actions.construct.name',
      descriptionKey: 'actions.construct.description',
      roundAvailable: 1,
      gainPerRound: {},
      canBeExecutedByPlayer: () => true,
      execute: () => {
        events.push('original')
        return { type: 'ok' }
      },
    }
    const replacementA: ActionDefinition = {
      id: 'multi-replace-a',
      nameKey: 'actions.plow.name',
      descriptionKey: 'actions.plow.description',
      roundAvailable: 1,
      gainPerRound: {},
      canBeExecutedByPlayer: () => true,
      execute: () => ({ type: 'ok' }),
    }
    const replacementB: ActionDefinition = {
      id: 'multi-replace-b',
      nameKey: 'actions.fencing.name',
      descriptionKey: 'actions.fencing.description',
      roundAvailable: 1,
      gainPerRound: {},
      canBeExecutedByPlayer: () => true,
      execute: () => ({ type: 'ok' }),
    }
    requireActiveCardRegistry('engine-flow').registerListener({
      id: 'a-multi-replace',
      actions: [original.id],
      phases: ['computeReplace'],
      handler: () => ({
        decline: true,
        alternativeFlow: {
          type: 'leaf',
          actionId: replacementA.id,
          choiceLabelKey: 'test.replacementA',
        },
      }),
    })
    requireActiveCardRegistry('engine-flow').registerListener({
      id: 'b-multi-replace',
      actions: [original.id],
      phases: ['computeReplace'],
      handler: () => ({
        decline: true,
        alternativeFlow: {
          type: 'seq',
          choiceLabelKey: 'test.replacementB',
          children: [
            { type: 'leaf', actionId: original.id },
            { type: 'leaf', actionId: replacementB.id },
          ],
        },
      }),
    })
    const registry = new ActionRegistry()
    registry.register(original)
    registry.register(replacementA)
    registry.register(replacementB)
    const state = createState()
    const player = createPlayer()
    const space = createSpace(original)
    const makeEngine = () => new Engine({
      tree: new EngineTree(new ActionNode('action-multi-replace-original', original.id)),
      registry,
      hooks: new HookDispatcher(actionHooks),
      log: new LogStore(),
    })

    const nestedEngine = makeEngine()
    expect(nestedEngine.proceed({ state, player, space }).type).toBe('ok')
    const topChoice = nestedEngine.proceed({ state, player, space })
    expect(topChoice.type).toBe('choice')
    if (topChoice.type !== 'choice') return
    expect(topChoice.choice.options.map((option) => option.labelKey)).toEqual([
      'test.replacementA',
      'test.replacementB',
      'ui.interactionDoNotReplace',
    ])
    const replacementBOption = topChoice.choice.options.find(
      (option) => option.labelKey === 'test.replacementB',
    )
    expect(replacementBOption).toBeDefined()
    expect(nestedEngine.resolveChoice(replacementBOption!.value, { state, player, space }).type).toBe('ok')
    const nestedChoice = nestedEngine.proceed({ state, player, space })
    expect(nestedChoice.type).toBe('choice')
    if (nestedChoice.type !== 'choice') return
    expect(nestedChoice.choice.options.map((option) => option.labelKey)).toEqual([
      'test.replacementA',
      'ui.interactionDoNotReplace',
    ])

    const originalEngine = makeEngine()
    expect(originalEngine.proceed({ state, player, space }).type).toBe('ok')
    const originalChoice = originalEngine.proceed({ state, player, space })
    expect(originalChoice.type).toBe('choice')
    if (originalChoice.type !== 'choice') return
    const originalOption = originalChoice.choice.options.find(
      (option) => option.labelKey === 'ui.interactionDoNotReplace',
    )
    expect(originalOption).toBeDefined()
    expect(originalEngine.resolveChoice(originalOption!.value, { state, player, space }).type).toBe('ok')
    expect(events).toEqual(['original'])
  })

  it('replacement alternatives keep normal hook context while suppressing source replace recursion', () => {
    const events: string[] = []
    const sow: ActionDefinition = {
      id: 'sow',
      nameKey: 'actions.sow.name',
      descriptionKey: 'actions.sow.description',
      roundAvailable: 1,
      gainPerRound: {},
      canBeExecutedByPlayer: () => true,
      execute: ({ actionContext }) => {
        events.push(actionContext?.checkedReplaceAction === true ? 'sow:checked' : 'sow:normal')
        return { type: 'ok' }
      },
    }
    const fence: ActionDefinition = {
      id: 'fence',
      nameKey: 'actions.fencing.name',
      descriptionKey: 'actions.fencing.description',
      roundAvailable: 1,
      gainPerRound: {},
      canBeExecutedByPlayer: () => true,
      execute: () => {
        events.push('fence')
        return { type: 'ok' }
      },
    }
    requireActiveCardRegistry('engine-flow').registerListener({
      id: 'offer-sow-fence-replacement',
      actions: ['sow'],
      phases: ['computeReplace'],
      handler: (hookContext) => {
        events.push(hookContext.actionContext?.checkedReplaceAction === true
          ? 'replace:checked'
          : 'replace:normal')
        if (hookContext.actionContext?.checkedReplaceAction === true) return
        return {
          decline: true,
          alternativeFlow: {
            type: 'seq',
            choiceLabelKey: 'test.sowAndFence',
            children: [
              { type: 'leaf', actionId: 'sow' },
              { type: 'leaf', actionId: 'fence' },
            ],
          },
        }
      },
    })
    requireActiveCardRegistry('engine-flow').registerListener({
      id: 'before-unconditional-sow',
      actions: ['sow'],
      phases: ['before'],
      handler: (hookContext) => {
        events.push(hookContext.actionContext?.checkedReplaceAction === true
          ? 'before:checked'
          : 'before:normal')
        return undefined
      },
    })
    const registry = new ActionRegistry()
    registry.register(sow)
    registry.register(fence)
    const engine = new Engine({
      tree: new EngineTree(new ActionNode('action-sow', 'sow')),
      registry,
      hooks: new HookDispatcher(actionHooks),
      log: new LogStore(),
    })
    const state = createState()
    const player = createPlayer()
    const space = createSpace(sow)

    expect(engine.proceed({ state, player, space }).type).toBe('ok')
    const choiceStep = engine.proceed({ state, player, space })
    expect(choiceStep.type).toBe('choice')
    if (choiceStep.type !== 'choice') return
    const sowAndFence = choiceStep.choice.options.find((option) => option.labelKey === 'test.sowAndFence')
    expect(sowAndFence).toBeDefined()

    expect(engine.resolveChoice(sowAndFence!.value, { state, player, space }).type).toBe('ok')
    let step = engine.proceed({ state, player, space })
    let safety = 20
    while (safety-- > 0 && step.type === 'ok') {
      step = engine.proceed({ state, player, space })
    }

    expect(step.type).toBe('done')
    expect(events).toContain('before:normal')
    expect(events).toContain('sow:normal')
    expect(events).toContain('fence')
    expect(events).not.toContain('before:checked')
    expect(events).not.toContain('sow:checked')
  })

  it('marks replacement continuation descendant actions mandatory', () => {
    const original: ActionDefinition = {
      id: 'sow',
      nameKey: 'actions.sow.name',
      descriptionKey: 'actions.sow.description',
      roundAvailable: 1,
      gainPerRound: {},
      canBeExecutedByPlayer: () => true,
      execute: () => ({ type: 'ok' }),
    }
    const first: ActionDefinition = {
      id: 'replacement-continuation-first',
      nameKey: 'actions.gain.name',
      descriptionKey: 'actions.gain.description',
      roundAvailable: 1,
      gainPerRound: {},
      canBeExecutedByPlayer: () => true,
      execute: () => ({ type: 'ok' }),
    }
    const blocked: ActionDefinition = {
      id: 'replacement-continuation-blocked',
      nameKey: 'actions.bake-bread.name',
      descriptionKey: 'actions.bake-bread.description',
      roundAvailable: 1,
      gainPerRound: {},
      canBeExecutedByPlayer: () => false,
      execute: () => ({ type: 'ok' }),
    }
    requireActiveCardRegistry('engine-flow').registerListener({
      id: 'offer-blocking-replacement-continuation',
      actions: ['sow'],
      phases: ['computeReplace'],
      handler: (hookContext) => {
        if (hookContext.actionContext?.checkedReplaceAction === true) return
        return {
          decline: true,
          alternativeFlow: {
            type: 'seq',
            choiceLabelKey: 'test.replacementContinuation',
            children: [
              { type: 'leaf', actionId: first.id },
              { type: 'leaf', actionId: blocked.id },
            ],
          },
        }
      },
    })
    const registry = new ActionRegistry()
    registry.register(original)
    registry.register(first)
    registry.register(blocked)
    const engine = new Engine({
      tree: new EngineTree(new ActionNode('action-replacement-continuation-original', original.id)),
      registry,
      hooks: new HookDispatcher(actionHooks),
      log: new LogStore(),
    })
    const state = createState()
    const player = createPlayer()
    const space = createSpace(original)

    expect(engine.proceed({ state, player, space }).type).toBe('ok')
    const insertedFirst = engine._internals().tree.allNodes()
      .find((node): node is ActionNode => node instanceof ActionNode && node.actionId === first.id)
    const insertedBlocked = engine._internals().tree.allNodes()
      .find((node): node is ActionNode => node instanceof ActionNode && node.actionId === blocked.id)

    expect(insertedFirst?.mandatory).toBe(true)
    expect(insertedBlocked?.mandatory).toBe(true)

    const choiceStep = engine.proceed({ state, player, space })
    expect(choiceStep.type).toBe('choice')
    if (choiceStep.type !== 'choice') return
    const replacementOption = choiceStep.choice.options.find(
      (option) => option.labelKey === 'test.replacementContinuation',
    )
    expect(replacementOption).toBeDefined()
    expect(engine.resolveChoice(replacementOption!.value, { state, player, space }).type).toBe('ok')
    const blockedStep = engine.proceed({ state, player, space })

    expect(blockedStep).toMatchObject({
      type: 'blocked',
      actionId: blocked.id,
      mandatory: true,
    })
  })

  it('or choices show action-or-replace when computeReplace is available', () => {
    const plow: ActionDefinition = {
      id: 'plow',
      nameKey: 'actions.plow.name',
      descriptionKey: 'actions.plow.description',
      roundAvailable: 1,
      gainPerRound: {},
      canBeExecutedByPlayer: () => true,
      execute: () => ({ type: 'ok' }),
    }
    const sow: ActionDefinition = {
      id: 'sow',
      nameKey: 'actions.sow.name',
      descriptionKey: 'actions.sow.description',
      roundAvailable: 1,
      gainPerRound: {},
      canBeExecutedByPlayer: () => true,
      execute: () => ({ type: 'ok' }),
    }
    requireActiveCardRegistry('engine-flow').registerListener({
      id: 'offer-sow-replacement',
      actions: ['sow'],
      phases: ['computeReplace'],
      handler: (hookContext) => {
        if (hookContext.actionContext?.checkedReplaceAction === true) return
        return {
          decline: true,
          alternativeFlow: {
            type: 'leaf',
            actionId: 'plow',
            choiceLabelKey: 'ui.interactionUseCard',
            choiceLabelParams: { cardNameKey: 'occupations.A094_LazySowman.name' },
          },
        }
      },
    })
    const registry = new ActionRegistry()
    registry.register(plow)
    registry.register(sow)
    const engine = new Engine({
      tree: new EngineTree(new OrNode('root-or', [
        new ActionNode('action-plow', 'plow'),
        new ActionNode('action-sow', 'sow'),
      ], 'ui.interactionCultivationSelect')),
      registry,
      hooks: new HookDispatcher(actionHooks),
      log: new LogStore(),
    })
    const state = createState()
    const player = createPlayer()
    const space = createSpace(sow)

    const step = engine.proceed({ state, player, space })
    expect(step.type).toBe('choice')
    if (step.type !== 'choice') return
    expect(step.choice.options.map((option) => option.labelKey)).toEqual([
      'actions.plow.name',
      'ui.interactionActionOrReplace',
    ])
    const sowOption = step.choice.options.find((option) => option.labelKey === 'ui.interactionActionOrReplace')
    expect(sowOption?.labelParams).toEqual({ actionNameKey: 'actions.sow.name' })
  })

  it('optional metadata auto-skips when host is not doable', () => {
    const action: ActionDefinition = {
      id: 'blocked-action',
      nameKey: 'test',
      descriptionKey: 'test',
      roundAvailable: 1,
      gainPerRound: {},
      canBeExecutedByPlayer: () => false,
      execute: () => ({ type: 'ok' }),
    }
    const registry = new ActionRegistry()
    registry.register(action)
    const optional = new ActionNode('action-blocked', 'blocked-action')
    optional.optional = true
    optional.optionalActive = false
    optional.optionalPromptKey = 'ui.interactionOptionalAction'
    const engine = new Engine({
      tree: new EngineTree(optional),
      registry,
      hooks: new HookDispatcher(actionHooks),
      log: new LogStore(),
    })
    const state = createState()
    const player = createPlayer()
    const space = createSpace(action)

    const step = engine.proceed({ state, player, space })
    expect(step.type).toBe('ok')
    expect(optional.getState()).toBe('resolved')
  })

  it('optional plow leaf auto-skips when allowed tiles have no plowable intersection', () => {
    const registry = new ActionRegistry()
    registry.register(plowAction)
    const optional = new ActionNode(
      'action-d1-plow',
      'plow',
      'D001_ZigzagHarrow',
      undefined,
      undefined,
      undefined,
      {
        allowedTiles: [
          { row: 1, col: 4 },
          { row: -1, col: 2 },
        ],
      },
    )
    optional.optional = true
    optional.optionalActive = false
    optional.optionalPromptKey = 'ui.interactionOptionalAction'
    const engine = new Engine({
      tree: new EngineTree(optional),
      registry,
      hooks: new HookDispatcher(actionHooks),
      log: new LogStore(),
    })
    const state = createState()
    const player = createPlayer()
    player.fields = [
      { row: 0, col: 2, stacks: [] },
      { row: 0, col: 3, stacks: [] },
      { row: 1, col: 3, stacks: [] },
    ]
    player.roomTiles = [
      { row: 2, col: 0 },
      { row: 1, col: 0 },
    ]
    player.stableTiles = [{ row: 1, col: 4 }]
    const space = createSpace(plowAction)

    const step = engine.proceed({ state, player, space })

    expect(step.type).toBe('ok')
    expect(optional.getState()).toBe('resolved')
  })

  it('optional metadata resolves when choosing __skip__', () => {
    const action: ActionDefinition = {
      id: 'skippable',
      nameKey: 'test',
      descriptionKey: 'test',
      roundAvailable: 1,
      gainPerRound: {},
      canBeExecutedByPlayer: () => true,
      execute: () => ({ type: 'ok' }),
    }
    const registry = new ActionRegistry()
    registry.register(action)
    const optional = new ActionNode('action-skip', 'skippable')
    optional.optional = true
    optional.optionalActive = false
    optional.optionalPromptKey = 'ui.interactionOptionalAction'
    const engine = new Engine({
      tree: new EngineTree(optional),
      registry,
      hooks: new HookDispatcher(actionHooks),
      log: new LogStore(),
    })
    const state = createState()
    const player = createPlayer()
    const space = createSpace(action)

    const step = engine.proceed({ state, player, space })
    expect(step.type).toBe('choice')

    const result = engine.resolveChoice('__skip__', { state, player, space })
    expect(result.type).toBe('ok')
    expect(optional.getState()).toBe('resolved')

    const done = engine.proceed({ state, player, space })
    expect(done.type).toBe('done')
  })

  it('optional xor exposes branch choices plus direct skip without accept prompt', () => {
    let executed = false
    const action: ActionDefinition = {
      id: 'xor-skippable',
      nameKey: 'test',
      descriptionKey: 'test',
      roundAvailable: 1,
      gainPerRound: {},
      canBeExecutedByPlayer: () => true,
      execute: () => {
        executed = true
        return { type: 'ok' }
      },
    }
    const registry = new ActionRegistry()
    registry.register(action)
    const optional = new XorNode('xor-opt', [
      new ActionNode('action-xor-skip', 'xor-skippable'),
    ], 'ui.interactionOptionalAction')
    optional.optional = true
    optional.optionalActive = false
    optional.optionalPromptKey = 'ui.interactionOptionalAction'
    const engine = new Engine({
      tree: new EngineTree(optional),
      registry,
      hooks: new HookDispatcher(actionHooks),
      log: new LogStore(),
    })
    const state = createState()
    const player = createPlayer()
    const space = createSpace(action)

    const step = engine.proceed({ state, player, space })
    expect(step.type).toBe('choice')
    if (step.type !== 'choice') return
    expect(step.choice.options.map((option) => option.value)).toEqual([
      'action-xor-skip',
      '__skip__',
    ])

    const result = engine.resolveChoice('__skip__', { state, player, space })
    expect(result.type).toBe('ok')
    expect(optional.getState()).toBe('resolved')
    expect(executed).toBe(false)
  })

  it('accepting optional xor activates the host and executes selected branch', () => {
    let executed = false
    const action: ActionDefinition = {
      id: 'xor-accept',
      nameKey: 'test',
      descriptionKey: 'test',
      roundAvailable: 1,
      gainPerRound: {},
      canBeExecutedByPlayer: () => true,
      execute: () => {
        executed = true
        return { type: 'ok' }
      },
    }
    const registry = new ActionRegistry()
    registry.register(action)
    const optional = new XorNode('xor-opt', [
      new ActionNode('action-xor-accept', 'xor-accept'),
    ], 'ui.interactionOptionalAction')
    optional.optional = true
    optional.optionalActive = false
    optional.optionalPromptKey = 'ui.interactionOptionalAction'
    const engine = new Engine({
      tree: new EngineTree(optional),
      registry,
      hooks: new HookDispatcher(actionHooks),
      log: new LogStore(),
    })
    const state = createState()
    const player = createPlayer()
    const space = createSpace(action)

    const step = engine.proceed({ state, player, space })
    expect(step.type).toBe('choice')
    const result = engine.resolveChoice('action-xor-accept', { state, player, space })
    expect(result.type).toBe('ok')
    expect(optional.optionalActive).toBe(true)
    expect(executed).toBe(true)
  })

  it('or node resolves when choosing __done__', () => {
    const a: ActionDefinition = {
      id: 'or-a',
      nameKey: 'test',
      descriptionKey: 'test',
      roundAvailable: 1,
      gainPerRound: {},
      canBeExecutedByPlayer: () => true,
      execute: () => ({ type: 'ok' }),
    }
    const b: ActionDefinition = {
      id: 'or-b',
      nameKey: 'test',
      descriptionKey: 'test',
      roundAvailable: 1,
      gainPerRound: {},
      canBeExecutedByPlayer: () => true,
      execute: () => ({ type: 'ok' }),
    }
    const registry = new ActionRegistry()
    registry.register(a)
    registry.register(b)
    const root = new OrNode('or', [
      new ActionNode('action-a', 'or-a'),
      new ActionNode('action-b', 'or-b'),
    ])
    const engine = new Engine({
      tree: new EngineTree(root),
      registry,
      hooks: new HookDispatcher(actionHooks),
      log: new LogStore(),
    })
    const state = createState()
    const player = createPlayer()
    const space = createSpace(a)

    const first = engine.proceed({ state, player, space })
    expect(first.type).toBe('choice')
    engine.resolveChoice('action-a', { state, player, space })

    const second = engine.proceed({ state, player, space })
    expect(second.type).toBe('choice')
    if (second.type !== 'choice') return
    expect(second.choice.options.map((o) => o.value)).toContain('__done__')

    engine.resolveChoice('__done__', { state, player, space })
    const done = engine.proceed({ state, player, space })
    expect(done.type).toBe('done')
  })

  const collectDescriptionLabelKeys = (preview: ChoiceDescriptionPreview | undefined): string[] => {
    if (!preview) return []
    if (preview.kind === 'action') return [preview.labelKey]
    return preview.parts.flatMap(collectDescriptionLabelKeys)
  }

  it('xor of pure gain branches: options use action nameKeys not ui.interactionResourceExchange', () => {
    const registry = new ActionRegistry()
    registry.register(payAction)
    registry.register(gainAction)
    const root = new XorNode('xor-gains', [
      new ActionNode('gain-wood', 'gain', 'E126_TaxCollector', { wood: 2 }),
      new ActionNode('gain-clay', 'gain', 'E126_TaxCollector', { clay: 2 }),
    ])
    const engine = new Engine({
      tree: new EngineTree(root),
      registry,
      hooks: new HookDispatcher(actionHooks),
      log: new LogStore(),
    })
    const state = createState()
    const player = createPlayer()
    const space = createSpace(gainAction)
    const first = engine.proceed({ state, player, space })
    expect(first.type).toBe('choice')
    if (first.type !== 'choice') return
    for (const opt of first.choice.options) {
      expect(opt.labelKey).not.toBe('ui.interactionResourceExchange')
      expect(collectDescriptionLabelKeys(opt.descriptionPreview)).toEqual(['actions.gain.name'])
    }
  })

  it('xor of pay-then-gain sequences: describes each complete exchange once', () => {
    const registry = new ActionRegistry()
    registry.register(payAction)
    registry.register(gainAction)
    const root = new XorNode('xor-studio', [
      new SequenceNode('seq-wood', [
        new ActionNode('pay-w', 'pay', 'C055_Studio', { wood: 1 }),
        new ActionNode('gain-w', 'gain', 'C055_Studio', { food: 2 }),
      ]),
      new SequenceNode('seq-clay', [
        new ActionNode('pay-c', 'pay', 'C055_Studio', { clay: 1 }),
        new ActionNode('gain-c', 'gain', 'C055_Studio', { food: 2 }),
      ]),
    ])
    const engine = new Engine({
      tree: new EngineTree(root),
      registry,
      hooks: new HookDispatcher(actionHooks),
      log: new LogStore(),
    })
    const state = createState()
    const player = createPlayer()
    state.players.push(player)
    player.resources.wood = 2
    player.resources.clay = 2
    const space = createSpace(payAction)
    const first = engine.proceed({ state, player, space })
    expect(first.type).toBe('choice')
    if (first.type !== 'choice') return
    for (const opt of first.choice.options) {
      expect(opt.labelKey).not.toBe('ui.interactionResourceExchange')
      expect(collectDescriptionLabelKeys(opt.descriptionPreview)).toEqual(['ui.interactionResourceExchange'])
    }
  })

  it('xor of pay-then-bonus-vp vs pay-then-gain: descriptionPreview reflects each branch', () => {
    const registry = new ActionRegistry()
    registry.register(payAction)
    registry.register(gainAction)
    registry.register(bonusVpAction)
    const root = new XorNode('xor-paint', [
      new SequenceNode('seq-food', [
        new ActionNode('pay-f', 'pay', 'E039_Paintbrush', { clay: 1 }),
        new ActionNode('gain-f', 'gain', 'E039_Paintbrush', { food: 2 }),
      ]),
      new SequenceNode('seq-vp', [
        new ActionNode('pay-v', 'pay', 'E039_Paintbrush', { clay: 1 }),
        new ActionNode('bv', 'bonus-vp', 'E039_Paintbrush'),
      ]),
    ])
    const engine = new Engine({
      tree: new EngineTree(root),
      registry,
      hooks: new HookDispatcher(actionHooks),
      log: new LogStore(),
    })
    const state = createState()
    const player = createPlayer()
    state.players.push(player)
    player.resources.clay = 2
    const space = createSpace(payAction)
    const first = engine.proceed({ state, player, space })
    expect(first.type).toBe('choice')
    if (first.type !== 'choice') return
    const byValue = Object.fromEntries(first.choice.options.map((o) => [o.value, o]))
    const foodBranch = byValue['seq-food']
    const vpBranch = byValue['seq-vp']
    expect(foodBranch).toBeDefined()
    expect(vpBranch).toBeDefined()
    expect(foodBranch!.labelKey).not.toBe('ui.interactionResourceExchange')
    expect(vpBranch!.labelKey).not.toBe('ui.interactionResourceExchange')
    expect(collectDescriptionLabelKeys(foodBranch!.descriptionPreview)).toEqual(['ui.interactionResourceExchange'])
    expect(collectDescriptionLabelKeys(vpBranch!.descriptionPreview)).toEqual(['ui.interactionResourceExchange'])
  })

  it('optional action descriptions ignore custom choice labels', () => {
    const registry = new ActionRegistry()
    const exchangeLikeAction: ActionDefinition = {
      id: 'test-e53-exchange',
      nameKey: 'actions.exchange.name',
      descriptionKey: 'actions.exchange.description',
      roundAvailable: 1,
      gainPerRound: {},
      canBeExecutedByPlayer: () => true,
      execute: () => ({ type: 'ok' }),
    }
    registry.register(exchangeLikeAction)
    const optional = new ActionNode(
      'e53-exchange',
      'test-e53-exchange',
      'E053_BoarSpear',
      undefined,
      'cards.E053_BoarSpear.choice',
    )
    optional.optional = true
    optional.optionalActive = false
    optional.optionalPromptKey = 'ui.interactionOptionalAction'
    const engine = new Engine({
      tree: new EngineTree(optional),
      registry,
      hooks: new HookDispatcher(actionHooks),
      log: new LogStore(),
    })
    const first = engine.proceed({
      state: createState(),
      player: createPlayer(),
      space: createSpace(exchangeLikeAction),
    })

    expect(first.type).toBe('choice')
    if (first.type !== 'choice') return
    const accept = first.choice.options.find((option) => option.value === 'e53-exchange')
    expect(accept?.labelKey).toBe('cards.E053_BoarSpear.choice')
    expect(accept?.descriptionPreview).toMatchObject({
      kind: 'action',
      labelKey: 'actions.exchange.description',
    })
  })

  it('renders special-effect steps with semantic descriptions', () => {
    const placeFarmerAction: ActionDefinition = {
      id: 'place-farmer',
      nameKey: 'actions.place-farmer.name',
      descriptionKey: 'actions.place-farmer.description',
      roundAvailable: 1,
      gainPerRound: {},
      canBeExecutedByPlayer: () => true,
      execute: () => ({ type: 'ok' }),
    }
    const useBranch = new SequenceNode('use-offspring', [
      new ActionNode('pay-food', 'pay', 'A092_AdoptiveParents', { food: 1 }),
      new ActionNode('promote-newborn', 'special-effect', 'A092_AdoptiveParents', { kind: 'promote-first-newborn' }),
      new ActionNode('place-newborn', 'place-farmer', 'A092_AdoptiveParents'),
    ])
    useBranch.choiceLabelKey = 'ui.interactionUseAbility'
    const declineBranch = new SequenceNode('decline-offspring', [
      new ActionNode('emit-decline', 'special-effect', 'A092_AdoptiveParents', { kind: 'emit-card-triggered', accepted: false, optional: true }),
      new ActionNode('mark-decline', 'special-effect', 'A092_AdoptiveParents', { kind: 'set-extra-data', key: 'forfeitedThisRound', value: true }),
    ])
    declineBranch.choiceLabelKey = 'ui.interactionDecline'
    const registry = new ActionRegistry()
    registry.register(payAction)
    registry.register(specialEffectAction)
    registry.register(placeFarmerAction)
    const root = new XorNode('a92-choice', [useBranch, declineBranch])
    const engine = new Engine({
      tree: new EngineTree(root),
      registry,
      hooks: new HookDispatcher(actionHooks),
      log: new LogStore(),
    })
    const state = createState()
    const player = createPlayer()
    state.players.push(player)
    player.resources.food = 1
    const first = engine.proceed({ state, player, space: createSpace(payAction) })
    expect(first.type).toBe('choice')
    if (first.type !== 'choice') return
    const byValue = Object.fromEntries(first.choice.options.map((o) => [o.value, o]))
    expect(collectDescriptionLabelKeys(byValue['use-offspring']!.descriptionPreview)).toEqual([
      'actions.pay.name',
      'actions.special-effect.promote-first-newborn.name',
      'actions.place-farmer.name',
    ])
    expect(collectDescriptionLabelKeys(byValue['decline-offspring']!.descriptionPreview)).toEqual([
      'actions.special-effect.emit-card-triggered.declined.name',
    ])
    expect(byValue['decline-offspring']!.labelKey).toBe('ui.interactionDecline')
  })

  it('describes an optional one-step group as that optional step, not as a one-item sequence', () => {
    const registry = new ActionRegistry()
    registry.register(payAction)
    const step = new ActionNode('pay-food', 'pay', 'C115_Sower', { food: 1 })
    const optional = new SequenceNode('optional-one-step', [step])
    optional.optional = true

    const described = getNodeDescriptionPreview(optional, registry)
    expect(described).toMatchObject({ kind: 'action', optional: true, labelKey: 'actions.pay.name' })
    expect(getNodeDescriptionPreview(new SequenceNode('mandatory-one-step', [step]), registry))
      .toEqual(getNodeDescriptionPreview(step, registry))
    const twoSteps = new SequenceNode('optional-two-steps', [step, new ActionNode('pay-wood', 'pay', 'C115_Sower', { wood: 1 })])
    twoSteps.optional = true
    expect(getNodeDescriptionPreview(twoSteps, registry)).toMatchObject({ kind: 'group', operator: 'sequence', optional: true })
  })

  it('omits card infobox sync from special-effect descriptions', () => {
    const registry = new ActionRegistry()
    registry.register(payAction)
    registry.register(specialEffectAction)
    const branch = new SequenceNode('sync-note', [
      new ActionNode('pay-food', 'pay', 'C115_Sower', { food: 1 }),
      new ActionNode('clear-note', 'special-effect', 'C115_Sower', { kind: 'set-infobox', text: '' }),
    ])

    expect(collectDescriptionLabelKeys(getNodeDescriptionPreview(branch, registry))).toEqual([
      'actions.pay.name',
    ])
  })

  it('marks selected OR leaf action mandatory', () => {
    const action: ActionDefinition = {
      id: 'mandatory-or-leaf',
      nameKey: 'test',
      descriptionKey: 'test',
      roundAvailable: 1,
      gainPerRound: {},
      canBeExecutedByPlayer: () => true,
      execute: () => ({ type: 'ok' }),
    }
    const registry = new ActionRegistry()
    registry.register(action)
    const leaf = new ActionNode('action-or-leaf', action.id)
    const or = new OrNode('or-mandatory', [leaf], 'ui.interactionFlowSelect')
    const engine = new Engine({
      tree: new EngineTree(or),
      registry,
      hooks: new HookDispatcher(actionHooks),
      log: new LogStore(),
    })
    const state = createState()
    const player = createPlayer()
    const space = createSpace(action)

    const choiceStep = engine.proceed({ state, player, space })
    expect(choiceStep.type).toBe('choice')
    engine.resolveChoice('action-or-leaf', { state, player, space })

    expect(leaf.mandatory).toBe(true)
  })

  it('marks selected composite continuation and descendant actions mandatory', () => {
    const bake: ActionDefinition = {
      id: 'test-bake-in-composite',
      nameKey: 'test',
      descriptionKey: 'test',
      roundAvailable: 1,
      gainPerRound: {},
      canBeExecutedByPlayer: () => true,
      execute: () => ({ type: 'ok' }),
    }
    const fence: ActionDefinition = {
      id: 'test-fence-in-composite',
      nameKey: 'test',
      descriptionKey: 'test',
      roundAvailable: 1,
      gainPerRound: {},
      canBeExecutedByPlayer: () => true,
      execute: () => ({ type: 'ok' }),
    }
    const registry = new ActionRegistry()
    registry.register(bake)
    registry.register(fence)
    const bakeNode = new ActionNode('action-composite-bake', bake.id)
    const fenceNode = new ActionNode('action-composite-fence', fence.id)
    const sequence = new SequenceNode('seq-bake-fence', [bakeNode, fenceNode])
    const xor = new XorNode('xor-bake-fence', [sequence], 'ui.interactionFlowSelect')
    const engine = new Engine({
      tree: new EngineTree(xor),
      registry,
      hooks: new HookDispatcher(actionHooks),
      log: new LogStore(),
    })
    const state = createState()
    const player = createPlayer()
    const space = createSpace(bake)

    const choiceStep = engine.proceed({ state, player, space })
    expect(choiceStep.type).toBe('choice')
    engine.resolveChoice('seq-bake-fence', { state, player, space })

    expect(sequence.mandatory).toBe(true)
    expect(bakeNode.mandatory).toBe(true)
    expect(fenceNode.mandatory).toBe(true)
  })

  it('returns mandatory blocked when a selected composite later action is not doable', () => {
    const events: string[] = []
    const first: ActionDefinition = {
      id: 'selected-composite-first',
      nameKey: 'test',
      descriptionKey: 'test',
      roundAvailable: 1,
      gainPerRound: {},
      canBeExecutedByPlayer: () => true,
      execute: () => {
        events.push('first')
        return { type: 'ok' }
      },
    }
    const blocked: ActionDefinition = {
      id: 'selected-composite-blocked',
      nameKey: 'test',
      descriptionKey: 'test',
      roundAvailable: 1,
      gainPerRound: {},
      canBeExecutedByPlayer: () => false,
      execute: () => ({ type: 'ok' }),
    }
    const registry = new ActionRegistry()
    registry.register(first)
    registry.register(blocked)
    const sequence = new SequenceNode('seq-selected-composite-blocked', [
      new ActionNode('action-selected-composite-first', first.id),
      new ActionNode('action-selected-composite-blocked', blocked.id),
    ])
    const xor = new XorNode('xor-selected-composite-blocked', [sequence], 'ui.interactionFlowSelect')
    const engine = new Engine({
      tree: new EngineTree(xor),
      registry,
      hooks: new HookDispatcher(actionHooks),
      log: new LogStore(),
    })
    const state = createState()
    const player = createPlayer()
    const space = createSpace(first)

    const choiceStep = engine.proceed({ state, player, space })
    expect(choiceStep.type).toBe('choice')
    expect(engine.resolveChoice(sequence.id, { state, player, space }).type).toBe('ok')
    const blockedStep = engine.proceed({ state, player, space })

    expect(events).toEqual(['first'])
    expect(blockedStep).toMatchObject({
      type: 'blocked',
      nodeId: 'action-selected-composite-blocked',
      actionId: blocked.id,
      mandatory: true,
    })
  })

  it('marks accepted optional single-action wrapper action mandatory', () => {
    const action: ActionDefinition = {
      id: 'optional-wrapped-mandatory',
      nameKey: 'test',
      descriptionKey: 'test',
      roundAvailable: 1,
      gainPerRound: {},
      canBeExecutedByPlayer: () => true,
      execute: () => ({ type: 'ok' }),
    }
    const registry = new ActionRegistry()
    registry.register(action)
    const wrapped = new ActionNode('action-wrapped-optional', action.id)
    const sequence = new SequenceNode('seq-wrapped-optional', [wrapped])
    sequence.optional = true
    sequence.optionalActive = false
    sequence.optionalPromptKey = 'ui.interactionOptionalAction'
    const engine = new Engine({
      tree: new EngineTree(sequence),
      registry,
      hooks: new HookDispatcher(actionHooks),
      log: new LogStore(),
    })
    const state = createState()
    const player = createPlayer()
    const space = createSpace(action)

    const choiceStep = engine.proceed({ state, player, space })
    expect(choiceStep.type).toBe('choice')
    const option = choiceStep.type === 'choice'
      ? choiceStep.choice.options.find((entry) => entry.value !== '__skip__')
      : undefined
    expect(option).toBeDefined()
    engine.resolveChoice(option!.value, { state, player, space })

    expect(sequence.optionalActive).toBe(true)
    expect(wrapped.mandatory).toBe(true)
  })

  it('returns mandatory blocked when a directly mandatory action is not doable', () => {
    const action: ActionDefinition = {
      id: 'mandatory-blocked-action',
      nameKey: 'test',
      descriptionKey: 'test',
      roundAvailable: 1,
      gainPerRound: {},
      canBeExecutedByPlayer: () => false,
      execute: () => ({ type: 'ok' }),
    }
    const registry = new ActionRegistry()
    registry.register(action)
    const node = new ActionNode('action-mandatory-blocked', action.id)
    node.mandatory = true
    const engine = new Engine({
      tree: new EngineTree(node),
      registry,
      hooks: new HookDispatcher(actionHooks),
      log: new LogStore(),
    })
    const state = createState()
    const player = createPlayer()
    const space = createSpace(action)

    const step = engine.proceed({ state, player, space })

    expect(step).toMatchObject({
      type: 'blocked',
      nodeId: 'action-mandatory-blocked',
      actionId: 'mandatory-blocked-action',
      mandatory: true,
    })
    expect(node.getState()).toBe('ready')
  })
})
