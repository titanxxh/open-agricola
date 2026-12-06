import type { EngineTree } from './tree'
import type { ActionRegistry } from './registry'
import type { HookDispatcher } from './dispatcher'
import type { LogStore } from './log-store'
import type { EventStore } from '../events/store'
import type { ActionExecutionResult } from '../contract/types'
import type { GameEvent } from '../contract/events'

export interface EngineInternals {
  tree: EngineTree
  registry: ActionRegistry
  hooks: HookDispatcher
  log: LogStore
  events: EventStore
  eventLogDerivations: Array<{
    events: GameEvent[]
    result: ActionExecutionResult
  }>
  internalChildResults: Map<string, Record<string, ActionExecutionResult>>
  counterRef: { value: number }
  pendingNodeIdRef: { value: string | null }
}
