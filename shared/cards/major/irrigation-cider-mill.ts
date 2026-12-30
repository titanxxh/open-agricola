import { defineMajorCard } from '../card-source'
import { coveredSpaceRules, millGoods, millImpl } from '../helpers/mill'

const CARD_ID = 'Major_Irrigation_CiderMill'

export const Major_Irrigation_CiderMill = defineMajorCard({
  meta: {
    id: CARD_ID,
    name: 'Cider Mill',
    deck: 'major',
    number: 213,
    category: 'GOODS_PROVIDER',
    cost: { wood: 1, reed: 1 },
    vp: 0,
    extraVp: true,
    requiresIrrigation: true,
    prerequisite: 'Free space next to water',
    desc: [
      '__Fruit Seeds__ (all players): get 1 <FRUIT> and 1 <CIDER>.',
      'When built and each time another player goes there, if empty: 1/2/2/3 <FOOD> for 1/2/3/4 water sides, 1 <CIDER> for 3 or 4. Take it in the harvest.',
      '2/4 water sides <ARROW-1X> 1/2 <SCORE>',
    ],
  },
  presentation: millGoods('cider'),
  impl: millImpl(CARD_ID, {
    good: 'cider',
    spaceId: 'fruit-seeds',
    descriptionKey: 'actions.fruit-seeds.coveredDescription',
    rules: coveredSpaceRules('fruit-seeds', {
      type: 'seq',
      children: [{ type: 'leaf', actionId: 'gain', params: { fruit: 1, cider: 1 } }],
    }),
  }),
})
