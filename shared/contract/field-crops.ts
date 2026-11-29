/** Goods that can lie as a stack on a field. Grain and vegetables are crops; the rest are sown only where a card allows. */
export const FIELD_CROPS = ['grain', 'vegetable', 'wood', 'stone', 'reed'] as const

export type FieldCrop = typeof FIELD_CROPS[number]

export const isFieldCrop = (value: unknown): value is FieldCrop =>
  typeof value === 'string' && (FIELD_CROPS as readonly string[]).includes(value)
