import { defineMajorCard } from '../card-source'
import { createSingleHarvestExchange } from '../helpers/stage-effects'

const CARD_ID = 'Major_Irrigation_FermentationVat'

export const Major_Irrigation_FermentationVat = defineMajorCard({
  meta: {
    id: CARD_ID,
    name: 'Fermentation Vat',
    deck: 'major',
    number: 202,
    category: 'FOOD_PROVIDER',
    cost: { clay: 1, stone: 3 },
    vp: 3,
    extraVp: false,
    requiresIrrigation: true,
    exchanges: [
      { from: { grain: 1 }, to: { food: 2 }, triggers: ['anytime'] },
      { from: { vegetable: 1 }, to: { food: 3 }, triggers: ['anytime'] },
      { from: { fruit: 1 }, to: { food: 3 }, triggers: ['anytime'] },
      { from: { fruit: 1 }, to: { cider: 1 }, max: 1, triggers: ['harvest'] },
    ],
    desc: [
      '[Anytime]',
      '<GRAIN> <ARROW> 2<FOOD>      <VEGETABLE> <ARROW> 3<FOOD>      <FRUIT> <ARROW> 3<FOOD>',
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
