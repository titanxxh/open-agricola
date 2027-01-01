import { defineMajorCard } from '../card-source'
import { coveredSpaceRules, millGoods, millImpl } from '../helpers/mill'

const CARD_ID = 'Major_Irrigation_BrineMill'

export const Major_Irrigation_BrineMill = defineMajorCard({
  meta: {
    id: CARD_ID,
    name: 'Brine Mill',
    deck: 'major',
    number: 203,
    category: 'GOODS_PROVIDER',
    cost: { wood: 1, reed: 1 },
    vp: 0,
    extraVp: true,
    requiresIrrigation: true,
    prerequisite: 'Free space next to water',
    desc: [
      '__Fishing__ (all players): take the <FOOD> there and/or build 1 canal for free.',
      'When built and each time another player goes there, if empty: 1/2/2/3 <FOOD> for 1/2/3/4 water sides, 1 canal for 3 or 4. Take it in the harvest.',
      '2/4 water sides <ARROW-1X> 1/2 <SCORE>',
    ],
  },
  presentation: millGoods('canal'),
  impl: millImpl(CARD_ID, {
    good: 'canal',
    spaceId: 'fishing',
    descriptionKey: 'actions.fishing.coveredDescription',
    rules: coveredSpaceRules('fishing', {
      type: 'or',
      children: [
        { type: 'leaf', actionId: 'collect' },
        { type: 'leaf', actionId: 'build-canals', actionContext: { exactCost: { max: 1 } } },
      ],
    }, { collectsGoods: true }),
  }),
})
