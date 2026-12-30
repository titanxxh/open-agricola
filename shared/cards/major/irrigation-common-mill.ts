import { defineMajorCard } from '../card-source'
import { coveredSpaceRules, millGoods, millImpl } from '../helpers/mill'

const CARD_ID = 'Major_Irrigation_CommonMill'

export const Major_Irrigation_CommonMill = defineMajorCard({
  meta: {
    id: CARD_ID,
    name: 'Common Mill',
    deck: 'major',
    number: 205,
    category: 'GOODS_PROVIDER',
    cost: { wood: 1, reed: 1 },
    vp: 0,
    extraVp: true,
    requiresIrrigation: true,
    prerequisite: 'Free space next to water',
    desc: [
      '__Day Laborer__ (all players): take the <FOOD> there. The space accumulates 2 <FOOD> each round.',
      'When built and each time another player goes there, if empty: 1/2/2/3 <FOOD> for 1/2/3/4 water sides, 1 <GRAIN> for 3 or 4. Take it in the harvest.',
      '2/4 water sides <ARROW-1X> 1/2 <SCORE>',
    ],
  },
  presentation: millGoods('grain'),
  impl: millImpl(CARD_ID, {
    good: 'grain',
    spaceId: 'day-laborer',
    descriptionKey: 'actions.day-laborer.coveredDescription',
    gainPerRound: { food: 2 },
    rules: coveredSpaceRules('day-laborer', {
      type: 'seq',
      children: [{ type: 'leaf', actionId: 'collect' }],
    }, { collectsGoods: true }),
  }),
})
