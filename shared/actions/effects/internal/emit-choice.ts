import type { ActionChoiceOption, ActionDefinition, ChoiceMultiSelect } from '../../../contract/types'
import type { PromptKey } from '../../../contract/prompt-keys'

export const emitChoiceAction: ActionDefinition = {
  id: 'emit-choice',
  nameKey: 'actions.emitChoice.name',
  descriptionKey: 'actions.emitChoice.description',
  roundAvailable: 1,
  gainPerRound: {},
  canBeExecutedByPlayer: () => true,
  execute: ({ params }) => {
    const choice = params as {
      options?: ActionChoiceOption[]
      promptKey?: PromptKey
      promptParams?: Record<string, unknown>
      multiSelect?: ChoiceMultiSelect
      requiresExplicitChoice?: boolean
    } | undefined
    const options = choice?.options
    if (Array.isArray(options) && options.length > 0) {
      return {
        type: 'request',
        request: {
          kind: 'choice', options,
          ...(choice?.multiSelect ? { multiSelect: choice.multiSelect, requiresExplicitChoice: true } : {}),
          ...(choice?.requiresExplicitChoice ? { requiresExplicitChoice: true } : {}),
        },
        promptKey: choice?.promptKey,
        promptParams: choice?.promptParams,
      }
    }
    return { type: 'ok' }
  },
  resolveChoice: () => ({ type: 'ok' }),
}
