import { defineMajorCard } from '../card-source'
import { millGoods, millImpl } from '../helpers/mill'

const CARD_ID = 'Major_Irrigation_FiberMill'

export const Major_Irrigation_FiberMill = defineMajorCard({
  meta: {
    id: CARD_ID,
    name: 'Fiber Mill',
    deck: 'major',
    number: 208,
    category: 'GOODS_PROVIDER',
    cost: { reed: 1, clay: 1 },
    vp: 0,
    extraVp: true,
    requiresIrrigation: true,
    prerequisite: 'Free space next to water',
    desc: [
      '__Reed Bank__ (all players): take the goods there. The space accumulates 1 <WOOD> and 1 <REED> each round.',
      'When built and each time another player goes there, if empty: 1/2/2/3 <FOOD> for 1/2/3/4 water sides, 1 <REED> for 3 or 4. Take it in the harvest.',
      '2/4 water sides <ARROW-1X> 1/2 <SCORE>',
    ],
  },
  presentation: millGoods('reed'),
  impl: millImpl(CARD_ID, {
    good: 'reed',
    spaceId: 'reed-bank',
    descriptionKey: 'actions.reed-bank.coveredDescription',
    gainPerRound: { wood: 1, reed: 1 },
  }),
})
