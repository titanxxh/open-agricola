import type { GameState, Resource } from '../../contract/types'

type Good = Exclude<keyof Resource, 'begging'>

const BASE_GOODS = ['wood', 'clay', 'reed', 'stone', 'food', 'grain', 'vegetable', 'sheep', 'boar', 'cattle'] as const satisfies readonly Good[]
const MOOR_GOODS = ['horse', 'fuel'] as const satisfies readonly Good[]
const IRRIGATION_GOODS = ['fruit', 'cider'] as const satisfies readonly Good[]

export const goodsForState = (
  state?: Pick<GameState, 'enableFarmersOfTheMoor' | 'enableIrrigation'> | null,
): readonly Good[] => [
  ...BASE_GOODS,
  ...(state?.enableFarmersOfTheMoor === true ? MOOR_GOODS : []),
  ...(state?.enableIrrigation === true ? IRRIGATION_GOODS : []),
]
