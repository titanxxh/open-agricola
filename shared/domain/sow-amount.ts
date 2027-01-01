import type { FieldCrop } from '../contract/field-crops'
export type SowCrop = FieldCrop

export const BASE_SOW_AMOUNT: Readonly<Record<SowCrop, number>> = Object.freeze({
  grain: 3, vegetable: 2, wood: 3, stone: 2, reed: 3, food: 3, fruit: 2,
})

export const MIN_SOW_AMOUNT = 1
