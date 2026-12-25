import type { CardListenerContext } from '../card-listeners'
import { defineOccupationCard } from '../card-source'
import { getStoredResource } from '../helpers/card-storage'
import type { ActionFlow, PlayerState, Resource } from '../../contract/types'

const CARD_ID = 'G162_WholesaleAgent'

const initial = { wood: 2, clay: 2, reed: 2, stone: 2 }
function collectRewards({ ownerPlayer, player }: CardListenerContext) {
  const flow = reward(ownerPlayer ?? player)
  if (flow) return { flow }
}

function reward(player: PlayerState, first = false): ActionFlow | undefined {
  const params: Partial<Resource> = {}
  for (const [resource, threshold] of [
    ['wood', 9],
    ['clay', 7],
    ['stone', 5],
    ['reed', 3],
  ] as const)
    if (player.resources[resource] >= threshold && (first || getStoredResource(player, CARD_ID, resource) >= 2))
      params[resource] = 2
  if (Object.keys(params).length)
    return { type: 'leaf', actionId: 'take-from-card', sourceCard: CARD_ID, targetPlayerId: player.id, params }
}

export const G162_WholesaleAgent = defineOccupationCard({
  meta: {
    id: "G162_WholesaleAgent",
    name: "Wholesale Agent",
    deck: "G",
    number: 162,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Place 2 <WOOD>, 2 <CLAY>, 2 <STONE>, and 2 <REED> on this card. Once you have at least 9 <WOOD>/7 <CLAY>/5 <STONE>/3 <REED> in your supply, you get the respective Goods from this card."],
    cost: {},
    players: "4+",
    implemented: true,
  },
  presentation: { counters: ['wood', 'clay', 'stone', 'reed'] },
  impl: {
    effect: {
      id: CARD_ID,
      onBuy: (_s, player) => {
        const take = reward(player, true)
        return {
          type: 'seq',
          children: [
            { type: 'leaf', actionId: 'store-on-card', sourceCard: CARD_ID, params: initial },
            ...(take ? [take] : []),
          ],
        }
      },
    },
    listeners: [
      {
        id: CARD_ID + '-move',
        cardIds: [CARD_ID],
        events: ['resource.moved'],
        phases: ['after'],
        scope: 'any',
        mandatory: true,
        handler: collectRewards,
      },
      {
        id: CARD_ID + '-convert',
        cardIds: [CARD_ID],
        actions: ['exchange'],
        phases: ['after'],
        scope: 'any',
        mandatory: true,
        handler: collectRewards,
      },
    ],
  },
})
