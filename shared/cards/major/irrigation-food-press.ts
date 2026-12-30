import { defineMajorCard } from '../card-source'
import { createSingleHarvestExchange } from '../helpers/stage-effects'

const CARD_ID = 'Major_Irrigation_FoodPress'

export const Major_Irrigation_FoodPress = defineMajorCard({
  meta: {
    id: CARD_ID,
    name: 'Food Press',
    deck: 'major',
    number: 201,
    category: 'FOOD_PROVIDER',
    cost: { clay: 2 },
    vp: 1,
    extraVp: false,
    requiresIrrigation: true,
    exchanges: [
      { from: { grain: 1 }, to: { food: 2 }, triggers: ['anytime'] },
      { from: { vegetable: 1 }, to: { food: 2 }, triggers: ['anytime'] },
      { from: { fruit: 1 }, to: { food: 2 }, triggers: ['anytime'] },
      { from: { fruit: 1 }, to: { cider: 1 }, max: 1, triggers: ['harvest'] },
    ],
    desc: [
      '[Anytime]',
      '<GRAIN> <ARROW> 2<FOOD>      <VEGETABLE> <ARROW> 2<FOOD>      <FRUIT> <ARROW> 2<FOOD>',
      '[Harvest]',
      '<FRUIT> <ARROW-1X> <CIDER>',
    ],
  },
  impl: {
    effect: {
      id: CARD_ID,
      onHarvest: createSingleHarvestExchange(CARD_ID),
    },
  },
})
