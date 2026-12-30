import type { GameState, ScoreCategoryKey } from '../../contract/types'

const BASE_CATEGORIES: readonly ScoreCategoryKey[] =
  ['grains', 'vegetables', 'sheeps', 'boars', 'cattles', 'fields', 'pastures', 'stables']
const IRRIGATION_CATEGORIES: readonly ScoreCategoryKey[] = ['fruits', 'fruitTrees', 'canals']

export const fourPointCategories = (state: Pick<GameState, 'enableIrrigation'>): readonly ScoreCategoryKey[] =>
  state.enableIrrigation === true ? [...BASE_CATEGORIES, ...IRRIGATION_CATEGORIES] : BASE_CATEGORIES

export const isFourPointCategory = (state: Pick<GameState, 'enableIrrigation'>, value: string): boolean =>
  fourPointCategories(state).some(category => category === value)

export const scoringCategoryOptions = (state: Pick<GameState, 'enableIrrigation'>) =>
  fourPointCategories(state).map(value => ({
    value, labelKey: 'ui.scoring' + value[0]!.toUpperCase() + value.slice(1),
  }))
