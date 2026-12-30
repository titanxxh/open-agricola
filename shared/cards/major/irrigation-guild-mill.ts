import { defineMajorCard } from '../card-source'
import type { ActionFlow, PlayerState } from '../../contract/types'
import { registerAdHocAction } from '../../actions/helpers/ad-hoc-action-registry'
import { coveredSpaceRules, millGoods, millImpl } from '../helpers/mill'
import { countOccupations } from '../helpers/card-type'

const CARD_ID = 'Major_Irrigation_GuildMill'
const OCCUPATION_FOOD = 'card_Major_Irrigation_GuildMill_food'

const foodForOccupations = (player: PlayerState): number =>
  [1, 3, 5, 7].filter(needed => countOccupations(player) >= needed).length

registerAdHocAction({
  id: OCCUPATION_FOOD,
  nameKey: 'actions.lessons.occupationFood',
  descriptionKey: 'actions.lessons.occupationFood',
  roundAvailable: 1,
  gainPerRound: {},
  canBeExecutedByPlayer: () => true,
  execute: ({ player }) => ({
    type: 'flow',
    flow: { type: 'leaf', actionId: 'gain', params: { food: foodForOccupations(player) } },
  }),
})

const flow: ActionFlow = {
  type: 'seq',
  children: [{ type: 'leaf', actionId: 'occupation' }, { type: 'leaf', actionId: OCCUPATION_FOOD }],
}

export const Major_Irrigation_GuildMill = defineMajorCard({
  meta: {
    id: CARD_ID,
    name: 'Guild Mill',
    deck: 'major',
    number: 211,
    category: 'GOODS_PROVIDER',
    cost: { wood: 1, clay: 2 },
    vp: 0,
    extraVp: true,
    requiresIrrigation: true,
    prerequisite: 'Free space next to water',
    desc: [
      '__Lessons__ (all players): play 1 occupation and then get 1/2/3/4 <FOOD> for at least 1/3/5/7 occupations in play.',
      'When built and each time another player goes there, if empty: 1/2/2/3 <FOOD> for 1/2/3/4 water sides, 1 <CLAY> for 3 or 4. Take it in the harvest.',
      '2/4 water sides <ARROW-1X> 1/2 <SCORE>',
    ],
  },
  presentation: millGoods('clay'),
  impl: millImpl(CARD_ID, {
    good: 'clay',
    spaceId: 'lessons',
    descriptionKey: 'actions.lessons.coveredDescription',
    rules: coveredSpaceRules('lessons', flow),
  }),
})
