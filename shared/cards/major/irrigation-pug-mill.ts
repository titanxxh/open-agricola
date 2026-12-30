import { defineMajorCard } from '../card-source'
import { millGoods, millImpl } from '../helpers/mill'

const CARD_ID = 'Major_Irrigation_PugMill'

export const Major_Irrigation_PugMill = defineMajorCard({
  meta: {
    id: CARD_ID,
    name: 'Pug Mill',
    deck: 'major',
    number: 206,
    category: 'GOODS_PROVIDER',
    cost: { wood: 1, clay: 1 },
    vp: 0,
    extraVp: true,
    requiresIrrigation: true,
    prerequisite: 'Free space next to water',
    desc: [
      '__Clay Pit__ (all players): take the <CLAY> there. The space accumulates 2 <CLAY> each round.',
      'When built and each time another player goes there, if empty: 1/2/2/3 <FOOD> for 1/2/3/4 water sides, 1 <CLAY> for 3 or 4. Take it in the harvest.',
      '2/4 water sides <ARROW-1X> 1/2 <SCORE>',
    ],
  },
  presentation: millGoods('clay'),
  impl: millImpl(CARD_ID, {
    good: 'clay',
    spaceId: 'clay-pit',
    descriptionKey: 'actions.clay-pit.coveredDescription',
    gainPerRound: { clay: 2 },
  }),
})
