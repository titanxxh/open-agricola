import { defineOccupationCard } from '../card-source'
import { getBoardColumns } from '../helpers/round-action-topology'
import {
  ACTION_SPACE_ATTACHMENTS_KEY,
  getActionSpaceAttachments,
  type ActionSpaceAttachment,
} from '../helpers/card-state'
import { gainLeaf } from '../helpers/pay-gain-node'
import { ownerSpecialEffect } from '../helpers/action-space-tokens'

const CARD_ID = 'G104_MasterOfNone'

const set = (owner: string, value: ActionSpaceAttachment[]) =>
  ownerSpecialEffect(CARD_ID, owner, { kind: 'set-extra-data', key: ACTION_SPACE_ATTACHMENTS_KEY, value })

export const G104_MasterOfNone = defineOccupationCard({
  meta: {
    id: "G104_MasterOfNone",
    name: "Master of None",
    deck: "G",
    number: 104,
    category: "GOODS_PROVIDER",
    desc: ["Place 2 <FOOD> on __Farm Expansion__, 1 <GRAIN> on __Farmland__, 1 <STONE> on __Major Improvement__, and 1 <PIG> on __Fencing__, if revealed. You get the Goods after you use these action spaces."],
    cost: {},
    players: "1+",
    implemented: true,
  },
  presentation: { actionSpaceAttachments: true },
  impl: {
    effect: {
      id: CARD_ID,
      onBuy: (state, player) => {
        const present = getBoardColumns(state).flat()
        const all: ActionSpaceAttachment[] = [
          { spaceId: 'farm-expansion', resources: { food: 2 } },
          { spaceId: 'farmland', resources: { grain: 1 } },
          { spaceId: 'major-improvement', resources: { stone: 1 } },
          { spaceId: 'fencing', resources: { boar: 1 } },
        ]
        return set(
          player.id,
          all.filter(a => present.includes(a.spaceId)),
        )
      },
    },
    listeners: [
      {
        id: CARD_ID,
        cardIds: [CARD_ID],
        actionSpaces: 'all',
        phases: ['after'],
        mandatory: true,
        handler: ({ player, space }) => {
          const items = getActionSpaceAttachments(player, CARD_ID)
          const here = items.find(a => a.spaceId === space.id)
          if (here)
            return {
              flow: {
                type: 'seq',
                children: [
                  set(
                    player.id,
                    items
                      .filter(a => a.spaceId !== space.id)
                      .map(({ spaceId, resources }) => ({ spaceId, resources: { ...resources } })),
                  ),
                  gainLeaf(CARD_ID, here.resources),
                ],
              },
            }
        },
      },
    ],
  },
})
