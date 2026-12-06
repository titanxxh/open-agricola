import type { ActionChoiceOption } from '../../contract/types'

export const MAX_DETAILED_CARD_CHOICES = 2

const cardNameNamespaces = { occupation: 'occupations', minor: 'minorImprovements', major: 'improvements' } as const

export const cardIdentityChoice = (cardId: string, kind: keyof typeof cardNameNamespaces, value = cardId): ActionChoiceOption => ({
  value,
  labelKey: `${cardNameNamespaces[kind]}.${cardId}.name`,
})

export const readTrueAction = (params?: Record<string, unknown>, actionContext?: Record<string, unknown>) =>
  params?.trueAction === false || actionContext?.trueAction === false ? false : undefined
