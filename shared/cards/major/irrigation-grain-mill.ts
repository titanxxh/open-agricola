import { defineMajorCard } from '../card-source'
import { coveredSpaceRules, millGoods, millImpl } from '../helpers/mill'

const CARD_ID = 'Major_Irrigation_GrainMill'

export const Major_Irrigation_GrainMill = defineMajorCard({
  meta: {
    id: CARD_ID,
    name: 'Grain Mill',
    deck: 'major',
    number: 204,
    category: 'GOODS_PROVIDER',
    cost: { wood: 1, clay: 1 },
    vp: 0,
    extraVp: true,
    requiresIrrigation: true,
    prerequisite: 'Free space next to water',
    desc: [
      '__Grain Seeds__ (all players): get 1 <GRAIN> and can then sow <GRAIN>.',
      'When built and each time another player goes there, if empty: 1/2/2/3 <FOOD> for 1/2/3/4 water sides, 1 <GRAIN> for 3 or 4. Take it in the harvest.',
      '2/4 water sides <ARROW-1X> 1/2 <SCORE>',
    ],
  },
  presentation: millGoods('grain'),
  impl: millImpl(CARD_ID, {
    good: 'grain',
    spaceId: 'grain-seeds',
    descriptionKey: 'actions.grain-seeds.coveredDescription',
    rules: coveredSpaceRules('grain-seeds', {
      type: 'seq',
      children: [
        { type: 'leaf', actionId: 'gain' },
        { type: 'leaf', actionId: 'sow', optional: true, actionContext: { cropType: 'grain', autoResolveSingleSelection: true } },
      ],
    }),
  }),
})
