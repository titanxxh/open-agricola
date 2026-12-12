import type { ActionChoiceOption } from '../../contract/types'

export const refreshChoiceOptions = (
  issued: readonly ActionChoiceOption[],
  available: readonly ActionChoiceOption[],
  key: (option: ActionChoiceOption) => string = option => option.value,
): ActionChoiceOption[] => {
  const remaining = new Map(available.map(option => [key(option), option]))
  const options = issued.map(option => {
    const id = key(option)
    const current = remaining.get(id)
    remaining.delete(id)
    return current ?? { ...option, disabled: true, disabledReasonKey: 'ui.interactionTriggerUnavailable' }
  })
  return [...options, ...remaining.values()]
}
