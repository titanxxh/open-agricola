import type { GameState } from '../contract/types'
import type { CardExchange } from '../contract/cards'

export const BASIC_CONVERSION_SOURCE_ID = '__basic__'

export const basicConversionExchanges: readonly CardExchange[] = [
  {
    from: { grain: 1 },
    to: { food: 1 },
    triggers: ['anytime'],
    sourceId: BASIC_CONVERSION_SOURCE_ID,
  },
  {
    from: { vegetable: 1 },
    to: { food: 1 },
    triggers: ['anytime'],
    sourceId: BASIC_CONVERSION_SOURCE_ID,
  },
]

export const getBasicConversionExchange = (idx: number): CardExchange | undefined => {
  if (!Number.isInteger(idx) || idx < 0) return undefined
  return basicConversionExchanges[idx]
}

export const WOOD_TO_FUEL_EXCHANGE_INDEX = 2

const woodToFuelExchange: CardExchange = {
  from: { wood: 1 }, to: { fuel: 1 }, triggers: ['anytime'], sourceId: BASIC_CONVERSION_SOURCE_ID,
  blockedAnytimeInteractionKinds: ['heating'],
}

const FRUIT_EXCHANGE_INDEX = 3

const fruitExchange: CardExchange = {
  from: { fruit: 1 }, to: { food: 1 }, triggers: ['anytime'], sourceId: BASIC_CONVERSION_SOURCE_ID,
}

export type BasicConversion = { index: number; exchange: CardExchange }

export const getBasicConversionExchanges = (
  state?: Pick<GameState, 'enableFarmersOfTheMoor' | 'enableIrrigation'>,
): readonly BasicConversion[] => [
  ...(state?.enableFarmersOfTheMoor === true ? [{ index: WOOD_TO_FUEL_EXCHANGE_INDEX, exchange: woodToFuelExchange }] : []),
  ...basicConversionExchanges.map((exchange, index) => ({ index, exchange })),
  ...(state?.enableIrrigation === true ? [{ index: FRUIT_EXCHANGE_INDEX, exchange: fruitExchange }] : []),
]
