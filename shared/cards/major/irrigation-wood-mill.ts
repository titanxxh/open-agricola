import { defineMajorCard } from '../card-source'
import { coveredSpaceRules, millGoods, millImpl } from '../helpers/mill'

const CARD_ID = 'Major_Irrigation_WoodMill'

export const Major_Irrigation_WoodMill = defineMajorCard({
  meta: {
    id: CARD_ID,
    name: 'Wood Mill',
    deck: 'major',
    number: 207,
    category: 'GOODS_PROVIDER',
    cost: { clay: 2, stone: 1 },
    vp: 0,
    extraVp: true,
    requiresIrrigation: true,
    prerequisite: 'Free space next to water',
    desc: [
      '__Forest__ (all players): take the <WOOD> there and get 1 <PIG>.',
      'When built and each time another player goes there, if empty: 1/2/2/3 <FOOD> for 1/2/3/4 water sides, 1 <PIG> for 3 or 4. Take it in the harvest.',
      '2/4 water sides <ARROW-1X> 1/2 <SCORE>',
    ],
  },
  presentation: millGoods('boar'),
  impl: millImpl(CARD_ID, {
    good: 'boar',
    spaceId: 'forest',
    descriptionKey: 'actions.forest.coveredDescription',
    rules: coveredSpaceRules('forest', {
      type: 'seq',
      children: [
        { type: 'leaf', actionId: 'collect' },
        { type: 'leaf', actionId: 'gain', params: { boar: 1 } },
      ],
    }, { collectsGoods: true }),
  }),
})
