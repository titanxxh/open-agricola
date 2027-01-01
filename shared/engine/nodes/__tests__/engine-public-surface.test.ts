import { describe, expect, it } from 'vitest'
import { Engine } from '../../engine'

describe('Engine surface guard', () => {
  const PUBLIC_API = [
    'describe',
    'injectBeforeFlows',
    'proceed',
    'resolveChoice',
    'restore',
    'snapshot',
  ]

  const PRIVATE_HELPERS = [
    '_internals',
    'getActiveAnytimeActionIds',
    'getActiveAnytimeActivation',
    'getPendingBlockedAnytimeIds',
    'offerBeforeAnytimeWindow',
    'insertFlowAfterPendingChoice',
    'getEffectiveOwnerPlayerId',
    'flushEventTransaction',
    'peekNextUnresolvedNodeId',
    'peekNextDriverStep',
    'peekPendingEnvelope',
    'peekPendingHost',
    'pendingBeforeResponse',
    'probeMandatoryContinuations',
    'refreshPendingOptions',
    'interruptedPrompts',
    'canStillStart',
    'outcomeOfContinue',
    'hasUnstartedMandatoryStep',
    'setEngineBlockedPending',
    'deferPendingActionCompletion',
    'hasPendingHostRequiringExternalResolution',
  ]

  it('public API matches the intended surface', () => {
    const proto = Engine.prototype
    const ownMethods = Object.getOwnPropertyNames(proto)
      .filter((name) => name !== 'constructor')
      .filter((name) => typeof (proto as unknown as Record<string, unknown>)[name] === 'function')
      .sort()

    const expected = [...PUBLIC_API, ...PRIVATE_HELPERS].sort()
    expect(ownMethods).toEqual(expected)
  })

  it('public API count is exactly 6', () => {
    expect(PUBLIC_API.length).toBe(6)
  })
})
