export const CROPS = ['grain', 'vegetable', 'fruit'] as const

export type Crop = typeof CROPS[number]

export const isCrop = (value: unknown): value is Crop =>
  typeof value === 'string' && (CROPS as readonly string[]).includes(value)

export const FIELD_CROPS = ['grain', 'vegetable', 'wood', 'stone', 'reed', 'food', 'fruit'] as const

export type FieldCrop = typeof FIELD_CROPS[number]

export const isFieldCrop = (value: unknown): value is FieldCrop =>
  typeof value === 'string' && (FIELD_CROPS as readonly string[]).includes(value)
