import { defineMajorCard } from '../card-source'
import { cardCountsAs } from '../helpers/card-type'
import { coveredSpaceRules, millGoods, millImpl } from '../helpers/mill'

const CARD_ID = 'Major_Irrigation_CouncilMill'

export const Major_Irrigation_CouncilMill = defineMajorCard({
  meta: {
    id: CARD_ID,
    name: 'Council Mill',
    deck: 'major',
    number: 209,
    category: 'GOODS_PROVIDER',
    cost: { wood: 2, reed: 1 },
    vp: 0,
    extraVp: true,
    requiresIrrigation: true,
    prerequisite: 'Free space next to water',
    desc: [
      '__Meeting Place__ (all players): become the starting player and/or play 1 minor improvement for 1 building resource less.',
      'When built and each time another player goes there, if empty: 1/2/2/3 <FOOD> for 1/2/3/4 water sides, 1 <REED> for 3 or 4. Take it in the harvest.',
      '2/4 water sides <ARROW-1X> 1/2 <SCORE>',
    ],
  },
  presentation: millGoods('reed'),
  impl: millImpl(CARD_ID, {
    good: 'reed',
    spaceId: 'meeting-place',
    descriptionKey: 'actions.meeting-place.coveredDescription',
    rules: coveredSpaceRules('meeting-place', {
      type: 'or',
      children: [
        { type: 'leaf', actionId: 'set-first-player' },
        { type: 'leaf', actionId: 'improvement', actionContext: { types: ['minor'] } },
      ],
    }),
    listeners: [{
      id: `${CARD_ID}-discount`,
      cardIds: [CARD_ID],
      scope: 'any',
      actions: ['improvement'],
      phases: ['computeCosts'],
      handler: ({ actionCardId, space, cardId, player }) =>
        (actionCardId ?? space.id) === 'meeting-place' && cardId !== undefined && cardCountsAs(cardId, 'minor', player)
        ? {
            bonuses: [{
              choices: (['wood', 'clay', 'reed', 'stone'] as const).map(resource =>
                ({ discount: { [resource]: 1 }, sources: [CARD_ID] })),
              optional: false,
              sources: [CARD_ID],
            }],
          }
        : undefined,
    }],
  }),
})
