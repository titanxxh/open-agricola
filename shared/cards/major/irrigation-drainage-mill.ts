import { defineMajorCard } from '../card-source'
import { coveredSpaceRules, millGoods, millImpl } from '../helpers/mill'

const CARD_ID = 'Major_Irrigation_DrainageMill'

export const Major_Irrigation_DrainageMill = defineMajorCard({
  meta: {
    id: CARD_ID,
    name: 'Drainage Mill',
    deck: 'major',
    number: 214,
    category: 'GOODS_PROVIDER',
    cost: { wood: 2, reed: 1 },
    vp: 0,
    extraVp: true,
    requiresIrrigation: true,
    prerequisite: 'Free space next to water',
    desc: [
      '__Irrigation__ (all players): build up to 4 canals for 1 <WOOD> each and then get 1 <CLAY>, <STONE> or <REED>.',
      'When built and each time another player goes there, if empty: 1/2/2/3 <FOOD> for 1/2/3/4 water sides, 1 canal for 3 or 4. Take it in the harvest.',
      '2/4 water sides <ARROW-1X> 1/2 <SCORE>',
    ],
  },
  presentation: millGoods('canal'),
  impl: millImpl(CARD_ID, {
    good: 'canal',
    spaceId: 'irrigation',
    descriptionKey: 'actions.irrigation.coveredDescription',
    rules: coveredSpaceRules('irrigation', {
      type: 'seq',
      children: [
        { type: 'leaf', actionId: 'build-canals', actionContext: { exactCost: { wood: 1, max: 4 } } },
        {
          type: 'xor',
          children: [
            { type: 'leaf', actionId: 'gain', params: { clay: 1 } },
            { type: 'leaf', actionId: 'gain', params: { stone: 1 } },
            { type: 'leaf', actionId: 'gain', params: { reed: 1 } },
          ],
        },
      ],
    }),
  }),
})
