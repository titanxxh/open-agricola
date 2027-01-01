import type {
  ChoiceEffectPreview,
  ActionExecutionContext,
  ActionExecutionResult,
  InternalActionChild,
  InteractionRequest,
} from '../../contract/types'
import type { GameEvent } from '../../contract/events'
import type { TriggerSnapshot } from '../../cards/helpers/trigger-snapshot'
import type { ComputeReplaceResult } from '../dispatcher'
import type { EngineContext, NodeStepResult } from '../types'
import { BaseNode } from './base'

export class ActionNode extends BaseNode {
  public actionId: string
  public actionSpaceUse?: ActionExecutionContext['actionSpaceUse']
  public sourceCard?: string
  public params?: Record<string, unknown>
  public expandFlow?: boolean
  public expandFlowIdStyle?: 'flow' | 'session'
  public actionContext?: Record<string, unknown>
  public effectPreview?: ChoiceEffectPreview
  public choiceLabelKey?: string
  public choiceLabelParams?: Record<string, unknown>
  public resolvedReplacement?: {
    actionId: string
    sourceCard?: string
    deferredAlternatives?: ComputeReplaceResult['alternatives']
  }
  public beforePhaseResolved = false
  public bodyStarted = false
  public selectedBranchChoice?: string
  public internalHostNodeId?: string
  public internalResultKey?: string
  public internalPaymentInfoFrom?: string
  public deferredHostResult?: ActionExecutionResult
  public deferredAfterHostCommitChildren?: InternalActionChild[]
  public deferredAfterHostChildren?: InternalActionChild[]
  public deferredHostCommitCompleted?: boolean
  public deferredHostTransactionEvents?: GameEvent[]
  public deferredHostActionEvents?: GameEvent[]
  public ownActionEvents?: GameEvent[]
  public deferredHostTriggerSnapshot?: TriggerSnapshot
  public deferredHostChoice?: string
  public deferredHostResultTargetNodeId?: string
  public deferredHostResultKey?: string
  public emittedRequest?: InteractionRequest

  constructor(
    id: string,
    actionId: string,
    sourceCard?: string,
    params?: Record<string, unknown>,
    choiceLabelKey?: string,
    choiceLabelParams?: Record<string, unknown>,
    actionContext?: Record<string, unknown>,
    effectPreview?: ChoiceEffectPreview,
    internalHostNodeId?: string,
    internalResultKey?: string,
    internalPaymentInfoFrom?: string,
  ) {
    super(id, 'action')
    this.actionId = actionId
    this.sourceCard = sourceCard
    this.params = params
    this.choiceLabelKey = choiceLabelKey
    this.choiceLabelParams = choiceLabelParams
    this.actionContext = actionContext
    this.effectPreview = effectPreview
    this.internalHostNodeId = internalHostNodeId
    this.internalResultKey = internalResultKey
    this.internalPaymentInfoFrom = internalPaymentInfoFrom
  }

  execute(
    context: ActionExecutionContext & { actionId: string },
    executor: (context: ActionExecutionContext) => ActionExecutionResult,
  ) {
    return executor(context)
  }

  isDoable() {
    return true
  }

  step(_ctx: EngineContext): NodeStepResult {
    if (this.getState() === 'resolved') return { kind: 'done' }
    return { kind: 'execute', nodeId: this.id, actionId: this.actionId }
  }

  protected cursorData() {
    return {
      actionId: this.actionId,
      actionSpaceUse: this.actionSpaceUse,
      sourceCard: this.sourceCard,
      params: this.params,
      expandFlow: this.expandFlow,
      expandFlowIdStyle: this.expandFlowIdStyle,
      actionContext: this.actionContext,
      effectPreview: this.effectPreview,
      choiceLabelKey: this.choiceLabelKey,
      choiceLabelParams: this.choiceLabelParams,
      resolvedReplacement: this.resolvedReplacement,
      beforePhaseResolved: this.beforePhaseResolved,
      bodyStarted: this.bodyStarted,
      selectedBranchChoice: this.selectedBranchChoice,
      emittedRequest: this.emittedRequest,
      internalHostNodeId: this.internalHostNodeId,
      internalResultKey: this.internalResultKey,
      internalPaymentInfoFrom: this.internalPaymentInfoFrom,
      deferredHostResult: this.deferredHostResult,
      deferredAfterHostCommitChildren: this.deferredAfterHostCommitChildren,
      deferredAfterHostChildren: this.deferredAfterHostChildren,
      deferredHostCommitCompleted: this.deferredHostCommitCompleted,
      deferredHostTransactionEvents: this.deferredHostTransactionEvents,
      deferredHostActionEvents: this.deferredHostActionEvents,
      ownActionEvents: this.ownActionEvents,
      deferredHostTriggerSnapshot: this.deferredHostTriggerSnapshot,
      deferredHostChoice: this.deferredHostChoice,
      deferredHostResultTargetNodeId: this.deferredHostResultTargetNodeId,
      deferredHostResultKey: this.deferredHostResultKey,
    }
  }
}
