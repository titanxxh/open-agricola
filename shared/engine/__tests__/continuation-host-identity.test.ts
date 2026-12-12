import { beforeEach, describe, expect, it } from 'vitest'
import type { ActionDefinition, ActionFlow } from '../../contract/types'
import { deriveCanBeExecutedByFlow } from '../../actions/flow'
import { ActionHookRegistry } from '../../actions/hooks'
import { CardRegistry } from '../../cards/registry'
import { requireActiveCardRegistry, setActiveCardRegistry } from '../../cards/active-registry'
import { HookDispatcher } from '../dispatcher'
import { Engine } from '../engine'
import { cloneNode } from '../engine-utils'
import { LogStore } from '../log-store'
import { ActionNode, SequenceNode } from '../nodes'
import { ActionRegistry } from '../registry'
import { asActionSpace, makeEventTestPlayer, makeEventTestState } from './event-test-helpers'

const HOST = 'action-test-space'

const action = (id: string, doable = true): ActionDefinition => ({
  id, nameKey: 'test', descriptionKey: 'test', roundAvailable: 1, gainPerRound: {},
  canBeExecutedByPlayer: () => doable,
  execute: () => ({ type: 'ok' }),
})

function setup(flow: ActionFlow, extra: ActionDefinition[] = []) {
  const state = makeEventTestState()
  state.players.push({ ...makeEventTestPlayer(), id: 'p2', name: 'Bob', color: 'blue' })
  const registry = new ActionRegistry()
  const space = { ...action('test-space'), canBeExecutedByPlayer: deriveCanBeExecutedByFlow(), flow }
  for (const definition of [space, action('unpayable', false), action('payable'), ...extra]) registry.register(definition)
  const actionHooks = new ActionHookRegistry()
  const deps = { registry, hooks: new HookDispatcher(actionHooks), log: new LogStore(), requireRootCompletion: true }
  const engine = Engine.fromActionSpace('test-space', deps, 'p1')
  const actionSpace = asActionSpace(space)
  state.actionSpaces = [actionSpace]
  const context = { state, player: state.players[0]!, space: actionSpace, actionHooks }
  const probe = (options: Parameters<Engine['probeMandatoryContinuations']>[3] = {}) =>
    engine.probeMandatoryContinuations(state, actionSpace, 'p1', options)
  return { engine, deps, context, probe }
}

const active = { activeHostIds: new Set([HOST]) }

describe('continuation host identity', () => {
  beforeEach(() => setActiveCardRegistry(new CardRegistry()))

  const offerReplacement = () => requireActiveCardRegistry('continuation host replacement test').registerListener({
    id: 'test-space-replacement', actionSpaces: ['test-space'], phases: ['computeReplace'],
    handler: () => ({ decline: true, alternativeFlow: { type: 'leaf', actionId: 'payable' } }),
  })

  it('admits an unstarted space host only for a hand-off by its owner', () => {
    const { probe } = setup({ type: 'seq', children: [{ type: 'leaf', actionId: 'unpayable' }] })

    expect(probe()).toEqual([])
    expect(probe({ handoffFromPlayerId: 'p2' })).toEqual([])
    expect(probe({ handoffFromPlayerId: 'p1' })).toEqual([{
      hostId: HOST, nodeId: HOST, actionId: 'test-space', ownerPlayerId: 'p1', strictDoable: false,
    }])
  })

  it('keeps the host id when the space expands into its first required step', () => {
    const { engine, context, probe } = setup({
      type: 'seq',
      children: [{ type: 'leaf', actionId: 'unpayable' }, { type: 'leaf', actionId: 'payable', optional: true }],
    })

    expect(engine.proceed(context)).toMatchObject({ type: 'ok', nodeId: HOST })
    const [expanded] = probe(active)
    expect(expanded).toMatchObject({ hostId: HOST, actionId: 'unpayable', ownerPlayerId: 'p1', strictDoable: false })
    expect(expanded!.nodeId).not.toBe(HOST)
    expect(engine.getContinuationHostId(expanded!.nodeId)).toBe(HOST)
    expect(engine.getContinuationHostId(HOST)).toBe(HOST)
    expect(probe({ handoffFromPlayerId: 'p1' })).toEqual([])
    expect(engine.proceed(context)).toMatchObject({ type: 'blocked', nodeId: expanded!.nodeId, mandatory: true })
  })

  it.each([
    ['an optional step', 'seq', [{ type: 'leaf', actionId: 'payable', optional: true }, { type: 'leaf', actionId: 'unpayable' }]],
    ['an unordered group', 'parallel', [{ type: 'leaf', actionId: 'unpayable' }, { type: 'leaf', actionId: 'payable' }]],
  ] as const)('ends the host when the expanded flow starts with %s', (_label, type, children) => {
    const { engine, context, probe } = setup({ type, children: [...children] })

    expect(probe({ handoffFromPlayerId: 'p1' })).toEqual([expect.objectContaining({ hostId: HOST, nodeId: HOST })])
    engine.proceed(context)
    expect(probe(active)).toEqual([])
    expect(engine._internals().tree.allNodes().filter(node => node.continuationHostId !== undefined)).toEqual([])
  })

  it('probes the unstarted space with the listeners of that space', () => {
    const { probe } = setup({ type: 'seq', children: [{ type: 'leaf', actionId: 'unpayable' }] })
    offerReplacement()

    expect(probe({ handoffFromPlayerId: 'p1' })).toEqual([expect.objectContaining({ hostId: HOST, nodeId: HOST, strictDoable: true })])
  })

  it('passes the host id through the selected branch of an OR space', () => {
    const { engine, context, probe } = setup({
      type: 'or',
      children: [{ type: 'leaf', actionId: 'construct' }, { type: 'leaf', actionId: 'payable' }],
    }, [action('construct')])
    requireActiveCardRegistry('continuation host branch test').registerListener({
      id: 'test-branch-before', actions: ['construct'], phases: ['before'],
      handler: () => ({ flow: { type: 'leaf', actionId: 'payable' } }),
    })

    engine.proceed(context)
    const [choice] = probe(active)
    expect(choice).toMatchObject({ hostId: HOST, actionId: 'test-space' })
    const prompt = engine.proceed(context)
    if (prompt.type !== 'choice') throw new Error('expected the branch choice')
    const branch = prompt.choice.options.find(option => option.value !== choice!.nodeId && !option.value.startsWith('__'))!
    expect(engine.resolveChoice(branch.value, context).type).toBe('ok')

    const [selected] = probe(active)
    expect(probe(active)).toEqual([expect.objectContaining({ hostId: HOST, actionId: 'construct' })])
    expect(selected!.nodeId).not.toBe(choice!.nodeId)
  })

  it('passes the host id to a replacement offered when the branch is selected', () => {
    const { engine, context, probe } = setup({
      type: 'or',
      children: [{ type: 'leaf', actionId: 'construct' }, { type: 'leaf', actionId: 'payable' }],
    }, [action('construct')])
    requireActiveCardRegistry('continuation host branch replacement test').registerListener({
      id: 'test-branch-replacement', actions: ['construct'], phases: ['computeReplace'],
      handler: () => ({ decline: true, alternativeFlow: { type: 'leaf', actionId: 'payable' } }),
    })

    engine.proceed(context)
    const [choice] = probe(active)
    const prompt = engine.proceed(context)
    if (prompt.type !== 'choice') throw new Error('expected the branch choice')
    const branch = prompt.choice.options.find(option => option.value !== choice!.nodeId && !option.value.startsWith('__'))!
    expect(engine.resolveChoice(branch.value, context).type).toBe('ok')

    const [replacement] = probe(active)
    expect(probe(active)).toEqual([expect.objectContaining({ hostId: HOST, actionId: 'test-space' })])
    expect(replacement!.nodeId).not.toBe(choice!.nodeId)
  })

  it('keeps the explicit parent of a nested host that expands', () => {
    const { engine, context, probe } = setup({ type: 'seq', children: [{ type: 'leaf', actionId: 'unpayable' }] })
    const space = engine._internals().tree.findNodeById(HOST)
    if (!(space instanceof ActionNode)) throw new Error('expected the space node')
    space.continuationParentHostNodeId = 'outer-host'

    engine.proceed(context)
    expect(probe(active)).toEqual([expect.objectContaining({ hostId: HOST, actionId: 'unpayable', parentHostId: 'outer-host' })])
  })

  it('keeps the host id when a replacement is declined', () => {
    const { engine, context, probe } = setup({ type: 'seq', children: [{ type: 'leaf', actionId: 'construct' }] }, [action('construct')])
    offerReplacement()

    engine.proceed(context)
    const [choice] = probe(active)
    expect(choice).toMatchObject({ hostId: HOST, actionId: 'test-space' })
    expect(choice!.nodeId).not.toBe(HOST)
    const prompt = engine.proceed(context)
    if (prompt.type !== 'choice') throw new Error('expected the replacement choice')
    expect(prompt.choice.promptKey).toBe('ui.interactionSelectReplacement')
    const original = prompt.choice.options.at(-1)!.value
    engine.resolveChoice(original, context)

    expect(probe(active)).toEqual([expect.objectContaining({ hostId: HOST, nodeId: original, actionId: 'test-space' })])
    engine.proceed(context)
    expect(probe(active)).toEqual([expect.objectContaining({ hostId: HOST, actionId: 'construct' })])
  })

  it('starts the host when the replacement branch runs', () => {
    const { engine, context, probe } = setup({ type: 'seq', children: [{ type: 'leaf', actionId: 'unpayable' }] })
    offerReplacement()

    engine.proceed(context)
    expect(probe(active)).toEqual([expect.objectContaining({ hostId: HOST, strictDoable: true })])
    const prompt = engine.proceed(context)
    if (prompt.type !== 'choice') throw new Error('expected the replacement choice')
    expect(prompt.choice.options).toHaveLength(1)
    engine.resolveChoice(prompt.choice.options[0]!.value, context)

    expect(probe(active)).toEqual([])
  })

  it('reports the logical host of an explicit parent', () => {
    const { deps, context } = setup({ type: 'seq', children: [{ type: 'leaf', actionId: 'unpayable' }] })
    const host = new ActionNode('expanded-entry', 'unpayable')
    host.continuationHostId = HOST
    const nested = new ActionNode('nested-host', 'unpayable')
    nested.continuationParentHostNodeId = host.id
    for (const node of [host, nested]) {
      node.mandatory = true
      node.beforePhaseResolved = true
    }
    const engine = Engine.fromRoot(new SequenceNode('root', [nested, host]), deps)

    expect(engine.probeMandatoryContinuations(context.state, context.space, 'p1')).toEqual([
      expect.objectContaining({ hostId: nested.id, nodeId: nested.id, parentHostId: HOST }),
      { hostId: HOST, nodeId: host.id, actionId: 'unpayable', ownerPlayerId: 'p1', strictDoable: false },
    ])
  })

  it('nests a space used inside the pre-resolution chain of another space', () => {
    const { deps, context } = setup({ type: 'seq', children: [{ type: 'leaf', actionId: 'unpayable' }] })
    const inner = new ActionNode('action-inner-space', 'payable')
    inner.actionSpaceUse = { newPlacement: false }
    const outer = new ActionNode(HOST, 'test-space')
    outer.actionSpaceUse = { newPlacement: true }
    const engine = Engine.fromRoot(new SequenceNode('root', [new SequenceNode('before', [inner]), outer]), deps)

    expect(engine.probeMandatoryContinuations(context.state, context.space, 'p1', { handoffFromPlayerId: 'p1' })).toEqual([
      expect.objectContaining({ hostId: inner.id, parentHostId: HOST }),
      { hostId: HOST, nodeId: HOST, actionId: 'test-space', ownerPlayerId: 'p1', strictDoable: false },
    ])
  })

  it('does not admit a space whose action already ran and waits on its internal steps', () => {
    const { deps, context } = setup({ type: 'seq', children: [{ type: 'leaf', actionId: 'unpayable' }] })
    const deferred = new ActionNode('internal-host-action-test-space-1', 'test-space')
    deferred.actionSpaceUse = { newPlacement: true }
    deferred.deferredHostResult = { type: 'ok' }
    const engine = Engine.fromRoot(new SequenceNode('root', [deferred]), deps)
    const probe = (options: Parameters<Engine['probeMandatoryContinuations']>[3]) =>
      engine.probeMandatoryContinuations(context.state, context.space, 'p1', options)

    expect(probe({ handoffFromPlayerId: 'p1' })).toEqual([])
    expect(probe({ activeHostIds: new Set([deferred.id]) })).toEqual([expect.objectContaining({ hostId: deferred.id })])
  })

  it('keeps the host id across a clone and a cursor round trip', () => {
    const { engine, deps, context, probe } = setup({ type: 'seq', children: [{ type: 'leaf', actionId: 'unpayable' }] })
    engine.proceed(context)
    const [expanded] = probe(active)

    const cloned = Engine.fromRoot(cloneNode(engine._internals(), engine._internals().tree.root), deps)
    expect(cloned.probeMandatoryContinuations(context.state, context.space, 'p1', active))
      .toEqual([expect.objectContaining({ hostId: HOST, actionId: 'unpayable' })])

    const restored = Engine.fromActionSpace('test-space', deps, 'p1')
    restored.restore(JSON.parse(JSON.stringify(engine.snapshot())))
    expect(restored.probeMandatoryContinuations(context.state, context.space, 'p1', active)).toEqual([expanded])
  })

  it('treats a cursor without host ids as node-keyed hosts', () => {
    const { engine, deps, context, probe } = setup({ type: 'seq', children: [{ type: 'leaf', actionId: 'unpayable' }] })
    engine.proceed(context)
    const [expanded] = probe(active)
    const snapshot = JSON.parse(JSON.stringify(engine.snapshot()))
    for (const node of snapshot.treeCursor) delete node.data.continuationHostId

    const restored = Engine.fromActionSpace('test-space', deps, 'p1')
    restored.restore(snapshot)
    expect(restored.getContinuationHostId(expanded!.nodeId)).toBe(expanded!.nodeId)
    expect(restored.probeMandatoryContinuations(context.state, context.space, 'p1', active)).toEqual([])
    expect(restored.probeMandatoryContinuations(context.state, context.space, 'p1', {
      activeHostIds: new Set([expanded!.nodeId]),
    })).toEqual([{ ...expanded, hostId: expanded!.nodeId }])
  })
})
