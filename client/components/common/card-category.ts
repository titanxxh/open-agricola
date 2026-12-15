import { CARD_CATEGORIES, type CardCategory } from '../../../shared/contract/cards'
import { t, type Locale } from '../../../shared/i18n'

const CARD_CATEGORY_LABEL_KEYS: Readonly<Record<CardCategory, string>> = {
  ACTIONS_BOOSTER: 'ui.copy.components_common_PlayerCard.actions_booster_7493d2',
  LIVESTOCK_PROVIDER: 'ui.copy.components_common_PlayerCard.livestock_provider_6026da',
  BUILDING_RESOURCE_PROVIDER: 'ui.copy.components_common_PlayerCard.building_resource_bd538e',
  FARM_PLANNER: 'ui.copy.components_common_PlayerCard.farm_planner_c0b8df',
  CROP_PROVIDER: 'ui.copy.components_common_PlayerCard.crop_provider_fd9a4c',
  FOOD_PROVIDER: 'ui.copy.components_common_PlayerCard.food_provider_528932',
  GOODS_PROVIDER: 'ui.copy.components_common_PlayerCard.goods_provider_16420c',
  POINTS_PROVIDER: 'ui.copy.components_common_PlayerCard.points_provider_f02254',
}

const KNOWN_CATEGORIES: ReadonlySet<string> = new Set(CARD_CATEGORIES)

export const isCardCategory = (value: unknown): value is CardCategory =>
  typeof value === 'string' && KNOWN_CATEGORIES.has(value)

export const cardCategoryLabel = (locale: Locale, category: CardCategory): string =>
  t(locale, CARD_CATEGORY_LABEL_KEYS[category])
