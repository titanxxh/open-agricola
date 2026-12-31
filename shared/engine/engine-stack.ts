import type { PersonUseReceipt } from '../contract/person-use'
import type { Engine } from './engine'
import { readRetainedFlow } from './retained-collect'
import type { ActionFlow, FeedQueueEntry, PaymentResourceMap, Resource } from '../contract/types'
import type { EngineNode, PendingCursor, PendingEnvelope, PendingView } from './types'
import { pendingCursorFromEnvelope, pendingViewFromEnvelope } from './engine-utils'

export type EngineSource =
  | { kind: 'action'; actionId: string }
  | { kind: 'flow'; flow: ActionFlow }

export const INTERACTION_ONLY_ACTION_ID = '__interaction_only__'

export type SubFlowReason =
  | 'top-level'
  | 'stage-hook'
  | 'reorganize'
  | 'feed'
  | 'heating'
  | 'post-reap-anytime'
  | 'card-draft'
  | 'confirm-next-player'
  | 'confirm-player-switch'

export type StageResumeState = {
  hook: string
  playerIndex: number
  extra?: Record<string, unknown>
}

export type FeedOpportunityBaseline = {
  anytimeIds: string[]
  resources: Partial<Resource>
}

export type HarvestSettlementResume = {
  kind: 'feed'
  remaining: number
  foodUsed: number
  feedQueue: FeedQueueEntry[]
  resourcesConverted: Partial<Resource>
  opportunityBaseline?: FeedOpportunityBaseline
} | {
  kind: 'heating'
  fuelUsed: number
  providerPayments?: PaymentResourceMap
  woodToFuel: number
  feedQueue: FeedQueueEntry[]
}

export type EngineFrame = {
  frameId?: string
  engine: Engine
  source: EngineSource
  ownerPlayerIndex: number
  personUse?: PersonUseReceipt
  spaceId: string
  stageResume: StageResumeState | null
  deferredPlayerSwitch: {
    fromPlayerIndex: number
    toPlayerIndex: number
    confirmed?: boolean
    returnPlayerStack?: number[]
  } | null
  handoffSourcePlayerIndex?: number | null
  reason: SubFlowReason
  harvestSettlementResume?: HarvestSettlementResume
}

export type EngineFrameCursor = {
  frameId?: string
  source: EngineSource
  engineSnapshot: ReturnType<Engine['snapshot']>
  ownerPlayerIndex: number
  personUse?: PersonUseReceipt
  spaceId: string
  stageResume: StageResumeState | null
  deferredPlayerSwitch: {
    fromPlayerIndex: number
    toPlayerIndex: number
    confirmed?: boolean
    returnPlayerStack?: number[]
  } | null
  handoffSourcePlayerIndex?: number | null
  reason: SubFlowReason
  harvestSettlementResume?: HarvestSettlementResume
}

export type EngineStackCursor = {
  frames: EngineFrameCursor[]
  nextFrameId?: number
}

export function isSyntheticInteractionFrame(frame: EngineFrame): boolean {
  return (
    frame.source.kind === 'flow' &&
    (frame.source.flow as { actionId?: string }).actionId === INTERACTION_ONLY_ACTION_ID
  )
}

export class EngineStack {
  private frames: EngineFrame[] = []
  private nextFrameId = 1

  push(frame: EngineFrame): void {
    frame.frameId ??= `engine-frame-${this.nextFrameId++}`
    const match = /^engine-frame-(\d+)$/.exec(frame.frameId)
    if (match) this.nextFrameId = Math.max(this.nextFrameId, Number(match[1]) + 1)
    this.frames.push(frame)
  }

  pop(): EngineFrame | undefined {
    return this.frames.pop()
  }

  current(): EngineFrame | undefined {
    return this.frames[this.frames.length - 1]
  }

  replaceCurrentFrameEngine(engine: Engine, source: EngineSource): boolean {
    const frame = this.current()
    if (!frame) return false
    frame.engine = engine
    frame.source = source
    return true
  }

  setDeferredPlayerSwitch(deferredPlayerSwitch: NonNullable<EngineFrame['deferredPlayerSwitch']>): boolean {
    const frame = this.current()
    if (!frame) return false
    frame.deferredPlayerSwitch = deferredPlayerSwitch
    return true
  }

  clearDeferredPlayerSwitch(): boolean {
    const frame = this.current()
    if (!frame) return false
    frame.deferredPlayerSwitch = null
    return true
  }

  confirmDeferredPlayerSwitch(fromPlayerIndex: number, toPlayerIndex: number): boolean {
    const frame = this.current()
    if (!frame) return false
    const returnPlayerStack = frame.deferredPlayerSwitch?.returnPlayerStack
    frame.deferredPlayerSwitch = {
      fromPlayerIndex,
      toPlayerIndex,
      confirmed: true,
      returnPlayerStack,
    }
    return true
  }

  recordHandoffSource(playerIndex: number): void {
    for (const frame of this.frames) {
      if (frame.stageResume) frame.handoffSourcePlayerIndex = playerIndex
    }
  }

  recordVisiblePlayer(playerIndex: number): void {
    const frame = this.current()
    if (!frame || frame.reason === 'stage-hook') return
    const deferred = frame.deferredPlayerSwitch
    const visiblePlayerIndex = deferred?.confirmed
      ? deferred.toPlayerIndex
      : deferred?.fromPlayerIndex ?? frame.ownerPlayerIndex
    if (visiblePlayerIndex === playerIndex) return
    frame.deferredPlayerSwitch = playerIndex === frame.ownerPlayerIndex
      ? null
      : { fromPlayerIndex: visiblePlayerIndex, toPlayerIndex: playerIndex, confirmed: true }
  }

  depth(): number {
    return this.frames.length
  }

  allFrames(): readonly EngineFrame[] {
    return this.frames
  }

  getActiveAnytimeActivation() {
    for (let index = this.frames.length - 1; index >= 0; index--) {
      const activation = this.frames[index]!.engine.getActiveAnytimeActivation()
      if (activation) return activation
    }
  }

  getActiveAnytimeActionIds(playerId: string): string[] {
    return this.frames.flatMap((frame) => frame.engine.getActiveAnytimeActionIds(playerId))
  }

  clear(): void {
    this.frames.length = 0
  }

  peekPendingEnvelope(): PendingEnvelope | null {
    return this.current()?.engine.peekPendingEnvelope() ?? null
  }

  peekPendingView(): PendingView | null {
    return pendingViewFromEnvelope(this.peekPendingEnvelope())
  }

  peekPendingCursor(): PendingCursor | null {
    return pendingCursorFromEnvelope(this.peekPendingEnvelope())
  }

  peekPendingHost(): EngineNode | null {
    return this.current()?.engine.peekPendingHost() ?? null
  }

  peekNextUnresolvedNodeId(): string | null {
    return this.current()?.engine.peekNextUnresolvedNodeId() ?? null
  }

  getEffectiveOwnerPlayerId(
    nodeId: string,
    frameOwnerPlayerId?: string,
  ): string | undefined {
    return this.current()?.engine.getEffectiveOwnerPlayerId(nodeId, frameOwnerPlayerId)
  }

  insertFlowAfterPendingChoice(flow: ActionFlow, ownerPlayerId?: string): void {
    this.current()?.engine.insertFlowAfterPendingChoice(flow, ownerPlayerId)
  }

  toCursor(): EngineStackCursor {
    return {
      frames: this.frames.map((f) => ({
        frameId: f.frameId,
        source: f.source,
        engineSnapshot: f.engine.snapshot(),
        ownerPlayerIndex: f.ownerPlayerIndex,
        personUse: f.personUse,
        spaceId: f.spaceId,
        stageResume: f.stageResume,
        deferredPlayerSwitch: f.deferredPlayerSwitch,
        ...(f.handoffSourcePlayerIndex != null ? { handoffSourcePlayerIndex: f.handoffSourcePlayerIndex } : {}),
        reason: f.reason,
        ...(f.harvestSettlementResume ? { harvestSettlementResume: f.harvestSettlementResume } : {}),
      })),
      nextFrameId: this.nextFrameId,
    }
  }

  restoreFrameCounter(nextFrameId: number | undefined): void {
    if (nextFrameId !== undefined) this.nextFrameId = nextFrameId
  }

  static fromCursor(
    cursor: EngineStackCursor,
    rebuild: (
      source: EngineSource,
      snapshot: ReturnType<Engine['snapshot']>,
      frame: EngineFrameCursor,
    ) => Engine,
  ): EngineStack {
    const stack = new EngineStack()
    for (const fc of cursor.frames) {
      const source = fc.source.kind === 'flow' ? { ...fc.source, flow: readRetainedFlow(fc.source.flow) } : fc.source
      const engine = rebuild(source, fc.engineSnapshot, fc)
      stack.push({
        frameId: fc.frameId,
        engine,
        source,
        ownerPlayerIndex: fc.ownerPlayerIndex,
        personUse: fc.personUse,
        spaceId: fc.spaceId,
        stageResume: fc.stageResume,
        deferredPlayerSwitch: fc.deferredPlayerSwitch,
        ...(fc.handoffSourcePlayerIndex != null ? { handoffSourcePlayerIndex: fc.handoffSourcePlayerIndex } : {}),
        reason: fc.reason,
        ...(fc.harvestSettlementResume ? { harvestSettlementResume: fc.harvestSettlementResume } : {}),
      })
    }
    stack.restoreFrameCounter(cursor.nextFrameId)
    return stack
  }
}
