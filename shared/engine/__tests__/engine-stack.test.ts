import { describe, it, expect, vi } from 'vitest'
import { EngineStack, type EngineFrame } from '../engine-stack'
import { Engine } from '../engine'
import { EngineTree } from '../tree'
import { ActionRegistry } from '../registry'
import { HookDispatcher } from '../dispatcher'
import { LogStore } from '../log-store'
import { ActionNode } from '../nodes'

const actionHooks = new ActionHookRegistry()

import { ActionHookRegistry } from '../../actions/hooks'

const makeEngine = () =>
  new Engine({
    tree: new EngineTree(new ActionNode('action-noop', 'noop')),
    registry: new ActionRegistry(),
    hooks: new HookDispatcher(actionHooks),
    log: new LogStore(),
  })

const makeFrame = (overrides: Partial<EngineFrame> = {}): EngineFrame => ({
  engine: makeEngine(),
  source: { kind: 'flow', flow: { type: 'leaf', actionId: 'noop' } },
  ownerPlayerIndex: 0,
  spaceId: '__subflow:test',
  stageResume: null,
  deferredPlayerSwitch: null,
  reason: 'reorganize',
  ...overrides,
})

describe('EngineStack', () => {
  it('push then current returns frame', () => {
    const stack = new EngineStack()
    const frame = makeFrame({ ownerPlayerIndex: 1 })
    stack.push(frame)
    expect(stack.current()).toBe(frame)
    expect(stack.depth()).toBe(1)
  })

  it('push two then pop returns top, current returns bottom', () => {
    const stack = new EngineStack()
    const bottom = makeFrame({ ownerPlayerIndex: 0 })
    const top = makeFrame({ ownerPlayerIndex: 1 })
    stack.push(bottom)
    stack.push(top)
    expect(stack.pop()).toBe(top)
    expect(stack.current()).toBe(bottom)
    expect(stack.depth()).toBe(1)
  })

  it('empty stack returns undefined', () => {
    const stack = new EngineStack()
    expect(stack.current()).toBeUndefined()
    expect(stack.pop()).toBeUndefined()
    expect(stack.depth()).toBe(0)
  })

  it('toCursor then fromCursor preserves frame metadata', () => {
    const stack = new EngineStack()
    const frame = makeFrame({
      ownerPlayerIndex: 1,
      spaceId: '__subflow:reorganize',
      reason: 'reorganize',
      stageResume: { hook: 'onReorganizeComplete', playerIndex: 1, extra: { trigger: 'anytime' } },
    })
    stack.push(frame)

    const cursor = stack.toCursor()
    expect(cursor.frames).toHaveLength(1)
    expect(cursor.frames[0]!.ownerPlayerIndex).toBe(1)
    expect(cursor.frames[0]!.spaceId).toBe('__subflow:reorganize')
    expect(cursor.frames[0]!.reason).toBe('reorganize')
    expect(cursor.frames[0]!.stageResume).toEqual({
      hook: 'onReorganizeComplete', playerIndex: 1, extra: { trigger: 'anytime' },
    })

    const rebuilt = EngineStack.fromCursor(cursor, (_source, _snapshot, frameCursor) => {
      expect(frameCursor.ownerPlayerIndex).toBe(1)
      return frame.engine
    })
    expect(rebuilt.depth()).toBe(1)
    expect(rebuilt.current()!.ownerPlayerIndex).toBe(1)
    expect(rebuilt.current()!.reason).toBe('reorganize')
  })

  it('drops the retired reorganize undo marker from a stored frame', () => {
    const stack = new EngineStack()
    const frame = makeFrame({ reason: 'reorganize', spaceId: '__subflow:reorganize' })
    stack.push(frame)
    const stored = JSON.parse(JSON.stringify(stack.toCursor()))
    stored.frames[0].undoBoundaryOnResolve = true

    const rebuilt = EngineStack.fromCursor(stored, () => frame.engine)

    expect(rebuilt.current()).not.toHaveProperty('undoBoundaryOnResolve')
    expect(rebuilt.toCursor().frames[0]).not.toHaveProperty('undoBoundaryOnResolve')
    expect(rebuilt.current()!.reason).toBe('reorganize')
  })

  it('replaces the current frame engine and source together', () => {
    const stack = new EngineStack()
    const frame = makeFrame()
    const nextEngine = makeEngine()
    const nextSource = { kind: 'flow' as const, flow: { type: 'seq' as const, children: [] } }
    stack.push(frame)

    expect(stack.replaceCurrentFrameEngine(nextEngine, nextSource)).toBe(true)
    expect(stack.current()!.engine).toBe(nextEngine)
    expect(stack.current()!.source).toBe(nextSource)
  })

  it('updates deferred player switch state through named operations', () => {
    const stack = new EngineStack()
    stack.push(makeFrame())

    expect(stack.setDeferredPlayerSwitch({
      fromPlayerIndex: 0,
      toPlayerIndex: 1,
      returnPlayerStack: [2],
    })).toBe(true)
    expect(stack.current()!.deferredPlayerSwitch).toEqual({
      fromPlayerIndex: 0,
      toPlayerIndex: 1,
      returnPlayerStack: [2],
    })

    expect(stack.confirmDeferredPlayerSwitch(0, 1)).toBe(true)
    expect(stack.current()!.deferredPlayerSwitch).toEqual({
      fromPlayerIndex: 0,
      toPlayerIndex: 1,
      confirmed: true,
      returnPlayerStack: [2],
    })

    expect(stack.clearDeferredPlayerSwitch()).toBe(true)
    expect(stack.current()!.deferredPlayerSwitch).toBeNull()
  })

  it('records the anytime player as the visible player of an ordinary top frame', () => {
    const stale = { fromPlayerIndex: 2, toPlayerIndex: 3, confirmed: true, returnPlayerStack: [1, 2, 3] }
    const stack = new EngineStack()
    stack.push(makeFrame({ deferredPlayerSwitch: { ...stale } }))
    stack.recordVisiblePlayer(0)
    expect(stack.current()!.deferredPlayerSwitch).toBeNull()

    stack.push(makeFrame({ deferredPlayerSwitch: { ...stale } }))
    stack.recordVisiblePlayer(1)
    expect(stack.current()!.deferredPlayerSwitch).toEqual({ fromPlayerIndex: 3, toPlayerIndex: 1, confirmed: true })

    stack.push(makeFrame({ deferredPlayerSwitch: { ...stale } }))
    stack.recordVisiblePlayer(3)
    expect(stack.current()!.deferredPlayerSwitch).toEqual(stale)

    const stageFrame = makeFrame({
      reason: 'stage-hook',
      stageResume: { hook: 'onBreedPhase' } as EngineFrame['stageResume'],
      deferredPlayerSwitch: { ...stale },
    })
    stack.push(stageFrame)
    stack.recordVisiblePlayer(0)
    expect(stageFrame.deferredPlayerSwitch).toEqual(stale)

    stack.push(makeFrame({
      reason: 'reorganize',
      stageResume: { hook: 'onReorganizeComplete', playerIndex: 0 } as EngineFrame['stageResume'],
      deferredPlayerSwitch: { ...stale },
    }))
    stack.recordVisiblePlayer(0)
    expect(stack.current()!.deferredPlayerSwitch).toBeNull()
  })
})

describe('EngineStack query/write delegation', () => {
  const pushStubFrame = (stack: EngineStack, engine: Engine) => {
    stack.push({
      engine,
      source: { kind: 'flow', flow: { type: 'leaf', actionId: 'noop' } },
      ownerPlayerIndex: 0,
      spaceId: '__subflow:test',
      stageResume: null,
      deferredPlayerSwitch: null,
      reason: 'reorganize',
    })
  }

  it('peekPendingHost delegates to top frame engine; returns null when empty', () => {
    const stack = new EngineStack()
    expect(stack.peekPendingHost()).toBeNull()
    const engine = makeEngine()
    const fakeHost = { id: 'n1' } as unknown as ReturnType<Engine['peekPendingHost']>
    const spy = vi.spyOn(engine, 'peekPendingHost').mockReturnValue(fakeHost)
    pushStubFrame(stack, engine)
    expect(stack.peekPendingHost()).toBe(fakeHost)
    expect(spy).toHaveBeenCalledTimes(1)
  })

  it('peekPendingEnvelope delegates to top frame engine; returns null when empty', () => {
    const stack = new EngineStack()
    expect(stack.peekPendingEnvelope()).toBeNull()
    const engine = makeEngine()
    const envelope = {
      hostNodeId: 'n1',
      request: { kind: 'choice', options: [{ value: 'yes', labelKey: 'ui.yes' }] },
      choices: [{ value: 'yes', labelKey: 'ui.yes' }],
    } as ReturnType<Engine['peekPendingEnvelope']>
    const spy = vi.spyOn(engine, 'peekPendingEnvelope').mockReturnValue(envelope)
    pushStubFrame(stack, engine)
    expect(stack.peekPendingEnvelope()).toBe(envelope)
    expect(spy).toHaveBeenCalledTimes(1)
  })

  it('peekPendingHost delegates to top frame engine; returns null when empty', () => {
    const stack = new EngineStack()
    expect(stack.peekPendingHost()).toBeNull()
    const engine = makeEngine()
    const fakeHost = { id: 'n1' } as unknown as ReturnType<Engine['peekPendingHost']>
    const spy = vi.spyOn(engine, 'peekPendingHost').mockReturnValue(fakeHost)
    pushStubFrame(stack, engine)
    expect(stack.peekPendingHost()).toBe(fakeHost)
    expect(spy).toHaveBeenCalledTimes(1)
  })

  it('peekNextUnresolvedNodeId delegates to top frame engine; returns null when empty', () => {
    const stack = new EngineStack()
    expect(stack.peekNextUnresolvedNodeId()).toBeNull()
    const engine = makeEngine()
    const spy = vi.spyOn(engine, 'peekNextUnresolvedNodeId').mockReturnValue('n1')
    pushStubFrame(stack, engine)
    expect(stack.peekNextUnresolvedNodeId()).toBe('n1')
    expect(spy).toHaveBeenCalledTimes(1)
  })

  it('getEffectiveOwnerPlayerId delegates to top frame engine', () => {
    const stack = new EngineStack()
    expect(stack.getEffectiveOwnerPlayerId('n1', 'p1')).toBeUndefined()
    const engine = makeEngine()
    const spy = vi.spyOn(engine, 'getEffectiveOwnerPlayerId').mockReturnValue('p2')
    pushStubFrame(stack, engine)
    expect(stack.getEffectiveOwnerPlayerId('n1', 'p1')).toBe('p2')
    expect(spy).toHaveBeenCalledWith('n1', 'p1')
  })

  it('insertFlowAfterPendingChoice delegates to top frame engine', () => {
    const stack = new EngineStack()
    const engine = makeEngine()
    const spy = vi.spyOn(engine, 'insertFlowAfterPendingChoice').mockImplementation(() => {})
    pushStubFrame(stack, engine)
    const flow = { type: 'leaf' as const, actionId: 'test' }
    stack.insertFlowAfterPendingChoice(flow)
    expect(spy).toHaveBeenCalledWith(flow, undefined)
  })

  it('insertFlowAfterPendingChoice on empty stack is a no-op', () => {
    const stack = new EngineStack()
    expect(() => stack.insertFlowAfterPendingChoice({ type: 'leaf', actionId: 'noop' })).not.toThrow()
  })
})
