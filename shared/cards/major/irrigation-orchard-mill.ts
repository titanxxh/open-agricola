import { defineMajorCard } from '../card-source'
import { coveredSpaceRules, millGoods, millImpl } from '../helpers/mill'

const CARD_ID = 'Major_Irrigation_OrchardMill'

export const Major_Irrigation_OrchardMill = defineMajorCard({
  meta: {
    id: CARD_ID,
    name: 'Orchard Mill',
    deck: 'major',
    number: 212,
    category: 'GOODS_PROVIDER',
    cost: { wood: 1, reed: 1 },
    vp: 0,
    extraVp: true,
    requiresIrrigation: true,
    prerequisite: 'Free space next to water',
    desc: [
      '__Fruit Utilization__ (all players): play 1 minor improvement, plant fruit trees for 1 <FRUIT> each and/or press <FRUIT> into <CIDER> with a cooking improvement.',
      'When built and each time another player goes there, if empty: 1/2/2/3 <FOOD> for 1/2/3/4 water sides, 1 <FRUIT> for 3 or 4. Take it in the harvest.',
      '2/4 water sides <ARROW-1X> 1/2 <SCORE>',
    ],
  },
  presentation: millGoods('fruit'),
  impl: millImpl(CARD_ID, {
    good: 'fruit',
    spaceId: 'fruit-utilization',
    descriptionKey: 'actions.fruit-utilization.coveredDescription',
    rules: coveredSpaceRules('fruit-utilization', {
      type: 'or',
      children: [
        { type: 'leaf', actionId: 'improvement', actionContext: { types: ['minor'] } },
        { type: 'leaf', actionId: 'plant-fruit-trees' },
        { type: 'leaf', actionId: 'press-fruit' },
      ],
    }),
  }),
})
