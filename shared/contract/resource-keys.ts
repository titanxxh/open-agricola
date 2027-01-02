import type { CardProvidedPaymentResourceKey, PaymentResourceKey, Resource } from '../contract/types'

export const COLLECTABLE_RESOURCE_KEYS = [
  'wood', 'clay', 'reed', 'stone', 'food', 'grain', 'vegetable', 'sheep', 'boar', 'cattle',
] as const satisfies readonly (keyof Resource)[]
export type CollectableResource = (typeof COLLECTABLE_RESOURCE_KEYS)[number]

export const REAL_RESOURCE_KEYS = [
  ...COLLECTABLE_RESOURCE_KEYS, 'horse', 'fuel', 'fruit', 'cider', 'begging',
] as const satisfies ReadonlyArray<keyof Resource>

export const FUTURE_ACTION_KEYS = ['field', 'stable', 'fence', 'forest', 'moor', 'canal'] as const
export type FutureActionKey = (typeof FUTURE_ACTION_KEYS)[number]

export const PAYMENT_RESOURCE_KEYS = [
  ...REAL_RESOURCE_KEYS,
  'fence',
  'stable',
] as const satisfies ReadonlyArray<PaymentResourceKey>

const PAYMENT_RESOURCE_KEY_SET: ReadonlySet<string> = new Set(PAYMENT_RESOURCE_KEYS)

export const isCardProvidedPaymentResourceKey = (
  key: string,
): key is CardProvidedPaymentResourceKey => {
  const [cardId, localId, ...rest] = key.split(':')
  return rest.length === 0 && !!cardId && !!localId
}

export const isPaymentResourceKey = (key: string): key is PaymentResourceKey =>
  PAYMENT_RESOURCE_KEY_SET.has(key) || isCardProvidedPaymentResourceKey(key)

export const PSEUDO_RESOURCE_KEYS = [
  'occupation', 'field',
  'roomWood', 'roomClay', 'roomStone',
  'stable',
] as const

export type PseudoResourceKey = (typeof PSEUDO_RESOURCE_KEYS)[number]

const PSEUDO_SET: ReadonlySet<string> = new Set(PSEUDO_RESOURCE_KEYS)

export const isPseudoResourceKey = (key: string): key is PseudoResourceKey =>
  PSEUDO_SET.has(key)
