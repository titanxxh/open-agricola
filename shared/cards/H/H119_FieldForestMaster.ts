import { defineOccupationCard } from '../card-source'
import { isUnconditionalSow } from '../../actions/effects/sow'
import { getStoredResource } from '../helpers/card-storage'
import { getFarmyardFields } from '../helpers/card-field'
import { gainLeaf } from '../helpers/pay-gain-node'

const CARD_ID = 'H119_FieldForestMaster'

export const H119_FieldForestMaster = defineOccupationCard({
  meta: {
    id: "H119_FieldForestMaster",
    name: "Field Forest Master",
    deck: "H",
    number: 119,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["You immediately get 1 <WOOD> for each of your <FIELD> tiles and place an equal amount here. Each time you take an unconditional __Sow__ action, you also get 1 <WOOD> from here."],
    cost: {},
    players: "1+",
    implemented: true,
  },
  presentation: { counters: ['wood'] },
  impl: {
    effect: {
      id: CARD_ID,
      onBuy: (_s, player) => {
        const wood = getFarmyardFields(player).length
        if (wood)
          return {
            type: 'seq',
            children: [
              gainLeaf(CARD_ID, { wood }),
              { type: 'leaf', actionId: 'store-on-card', sourceCard: CARD_ID, params: { wood } },
            ],
          }
      },
    },
    listeners: [
      {
        id: CARD_ID,
        cardIds: [CARD_ID],
        actions: ['sow'],
        phases: ['after'],
        mandatory: true,
        requiresTrueAction: true,
        handler: ({ player, actionContext }) => {
          if (isUnconditionalSow(actionContext, player) && getStoredResource(player, CARD_ID, 'wood'))
            return { flow: { type: 'leaf', actionId: 'take-from-card', sourceCard: CARD_ID, params: { wood: 1 } } }
        },
      },
    ],
  },
})
