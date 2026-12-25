import { defineOccupationCard } from '../card-source'
import { getRoundPersonPlacementOrder } from '../helpers/round-placement'
import { peopleLeftToPlace } from '../../actions/guest-turns'
import { isCardFlagged } from '../helpers/card-state'
import { gainLeaf } from '../helpers/pay-gain-node'

const CARD_ID = 'F139_MasterCook'

export const F139_MasterCook = defineOccupationCard({
  meta: {
    id: "F139_MasterCook",
    name: "Master Cook",
    deck: "F",
    number: 139,
    category: "FOOD_PROVIDER",
    desc: ["Once per Round, you can skip placing your first Person. If you do, you immediately get 2 <FOOD>. (You can place that Person later as normal.)"],
    cost: {},
    players: "3+",
    implemented: true,
  },
  impl: {
    listeners: [
      {
        id: CARD_ID,
        cardIds: [CARD_ID],
        actions: ['anytime'],
        phases: ['anytime'],
        replacesTurn: true,
        handler: ({ state, player, actionHooks }) => {
          if (
            isCardFlagged(player, CARD_ID) ||
            getRoundPersonPlacementOrder(player).length ||
            !peopleLeftToPlace(state, player, actionHooks)
          )
            return
          return {
            sourceCard: CARD_ID,
            flow: {
              type: 'seq',
              children: [
                {
                  type: 'leaf',
                  actionId: 'special-effect',
                  sourceCard: CARD_ID,
                  params: { kind: 'set-flag', flag: true },
                },
                gainLeaf(CARD_ID, { food: 2 }),
              ],
            },
          }
        },
      },
    ],
    effect: {
      id: CARD_ID,
      onRoundStart: () => ({
        type: 'leaf',
        actionId: 'special-effect',
        sourceCard: CARD_ID,
        params: { kind: 'set-flag', flag: false },
      }),
    },
  },
})
