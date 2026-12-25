import { defineMinorCard } from '../card-source'
import { buildRoomFarmInteraction, buildStableFarmInteraction } from '../../domain/farmyard-interaction'
import { getAvailableStableSupplyCount } from '../../domain/supply-tokens'

const CARD_ID = 'H015_WebSaw'

export const H015_WebSaw = defineMinorCard({
  meta: {
    id: "H015_WebSaw",
    name: "Web Saw",
    deck: "H",
    number: 15,
    category: "FARM_PLANNER",
    desc: ["Each time you use the __Farm Expansion__ action space, additionally or alternatively, you can build both 1 <WOOD> Room and 1 <STABLE> for a total of 5 <WOOD> and 1 <REED>."],
    cost: { wood: 1 },
    prerequisite: "Still in Wooden House",
    implemented: true,
  },
  impl: {
    prerequisiteCheck: player => player.houseType === 'wood',
    listeners: [
      {
        id: CARD_ID,
        cardIds: [CARD_ID],
        actionSpaces: ['farm-expansion'],
        phases: ['computeReplace'],
        handler: ({ state, player, space, actionContext }) => {
          if (
            actionContext?.checkedReplaceAction ||
            !space.flow ||
            player.houseType !== 'wood' ||
            !getAvailableStableSupplyCount(state, player)
          )
            return
          const room = buildRoomFarmInteraction(player, 1)
          const stable = buildStableFarmInteraction(player, undefined, { max: 1, exactCost: {} })
          if (
            !room.maxSelections ||
            stable.farmType !== 'stable' ||
            !stable.maxSelections ||
            !stable.selectableTiles.some(t => room.selectableTiles.some(r => t.row !== r.row || t.col !== r.col))
          )
            return
          return {
            decline: true,
            sourceCard: CARD_ID,
            alternativeFlow: {
              type: 'seq',
              choiceLabelKey: 'cards.H015_WebSaw.name',
              children: [
                {
                  type: 'leaf',
                  actionId: 'construct',
                  sourceCard: CARD_ID,
                  actionContext: {
                    maxRooms: 1,
                    allowedRoomTypes: ['wood'],
                    exactCost: { wood: 5, reed: 1 },
                    cancelPolicy: 'forbidCancel',
                  },
                },
                {
                  type: 'leaf',
                  actionId: 'stables',
                  sourceCard: CARD_ID,
                  actionContext: { max: 1, exactCost: {}, cancelPolicy: 'forbidCancel' },
                },
                {
                  type: 'or',
                  optional: true,
                  children: [
                    { type: 'leaf', actionId: 'construct' },
                    { type: 'leaf', actionId: 'stables', actionContext: { specialStable: true } },
                  ],
                },
              ],
            },
          }
        },
      },
    ],
  },
})
