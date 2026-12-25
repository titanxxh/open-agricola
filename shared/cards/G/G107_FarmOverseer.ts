import { defineOccupationCard } from '../card-source'
import { getStableCountForCards } from '../../domain/stables'
import { getActionStableConstructions } from '../helpers/construction-events'
import { getActionFarmOperations } from '../helpers/farmyard-events'
import { getFarmyardFields } from '../helpers/card-field'
import { gainLeaf } from '../helpers/pay-gain-node'

const CARD_ID = 'G107_FarmOverseer'

export const G107_FarmOverseer = defineOccupationCard({
  meta: {
    id: "G107_FarmOverseer",
    name: "Farm Overseer",
    deck: "G",
    number: 107,
    category: "FOOD_PROVIDER",
    desc: ["Each time you plow at least 1 <FIELD>, you get 1 <FOOD> per <STABLE> on your Farm. Each time you build at least 1 <STABLE>, you get 1 <FOOD> per <FIELD> tile on your Farm."],
    cost: {},
    players: "1+",
    implemented: true,
  },
  impl: {
    listeners: [
      {
        id: CARD_ID,
        cardIds: [CARD_ID],
        actions: ['plow', 'stables'],
        phases: ['after'],
        mandatory: true,
        handler: c => {
          if (c.actionId === 'plow') {
            if (!getActionFarmOperations(c)?.some(op => op.kind === 'plow' && op.playerId === c.player.id)) return
          } else if (!getActionStableConstructions(c, c.player.id).length) return
          const food = c.actionId === 'plow' ? getStableCountForCards(c.player) : getFarmyardFields(c.player).length
          if (food) return { flow: gainLeaf(CARD_ID, { food }) }
        },
      },
    ],
  },
})
