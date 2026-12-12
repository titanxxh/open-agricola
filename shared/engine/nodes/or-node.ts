import type { ActionChoiceOption, InteractionRequest } from '../../contract/types'
import type { PromptKey } from '../../contract/prompt-keys'
import type { EngineNode, EngineContext, NodeStepResult, InteractionContextSnapshot } from '../types'
import { BaseNode } from './base'

export class OrNode extends BaseNode {
  public children: EngineNode[]
  public selectedChildId: string | null = null
  public promptKey?: PromptKey
  public emittedChoices: ActionChoiceOption[] = []
  public emittedPromptKey?: PromptKey
  public emittedPromptParams?: Record<string, unknown>
  public emittedRequest?: InteractionRequest
  public pendingActionId?: string | null
  public pendingContextSnapshot?: InteractionContextSnapshot

  constructor(id: string, children: EngineNode[], promptKey?: PromptKey) {
    super(id, 'or')
    this.children = children
    this.promptKey = promptKey
  }

  canFinish(): boolean {
    return this.children.some(child => child.getState() === 'resolved')
  }

  step(_ctx: EngineContext): NodeStepResult {
    return this.canFinish() ? { kind: 'done' } : { kind: 'continue' }
  }

  protected cursorData() {
    return {
      childrenIds: this.children.map((c) => c.id),
      selectedChildId: this.selectedChildId,
      promptKey: this.promptKey,
      emittedChoices: this.emittedChoices,
      emittedPromptKey: this.emittedPromptKey,
      emittedPromptParams: this.emittedPromptParams,
      emittedRequest: this.emittedRequest,
      pendingActionId: this.pendingActionId,
      pendingContextSnapshot: this.pendingContextSnapshot,
    }
  }
}
