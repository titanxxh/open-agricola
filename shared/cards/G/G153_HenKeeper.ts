import { defineOccupationCard } from '../card-source'
import type { ActionFlow } from '../../contract/types'
import type { CardImpl } from '../registry'
import { getStoredResource } from '../helpers/card-storage'
import { payLeaf } from '../helpers/pay-gain-node'

const CARD_ID = 'G153_HenKeeper'

const place = (grain: number): ActionFlow => ({
  type: 'seq',
  children: [
    payLeaf({ cardId: CARD_ID, cost: { grain } }),
    { type: 'leaf', actionId: 'store-on-card', sourceCard: CARD_ID, params: { grain } },
  ],
})

const cardImpl = {
  listeners: [{
    id: CARD_ID + '-harvested', cardIds: [CARD_ID], actions: ['reap'], phases: ['immediatelyAfter'],
    handler: ({ extraData, player }) => {
      if (extraData?.crop !== 'grain') return
      const placeable = Math.min(Number(extraData.amount) || 0, player.resources.grain)
      if (placeable <= 0) return
      const flow: ActionFlow = placeable === 1
        ? { ...place(1), optional: true }
        : { type: 'xor', optional: true, children: Array.from({ length: placeable }, (_, index) => place(index + 1)) }
      return { sourceCard: CARD_ID, flow }
    },
  }],
  effect: {
    id: CARD_ID,
    getRuleContributions: (player) => ({ heldCrops: { grain: getStoredResource(player, CARD_ID, 'grain') } }),
    computeBonusScore: (_state, player) => [2, 4, 6].filter(grain => getStoredResource(player, CARD_ID, 'grain') >= grain).length,
  },
} satisfies CardImpl

export const G153_HenKeeper = defineOccupationCard({
  presentation: { counters: ['grain'] },
  meta: {
    id: "G153_HenKeeper",
    name: "Hen Keeper",
    deck: "G",
    number: 153,
    category: "POINTS_PROVIDER",
    desc: ["You can place each <GRAIN> that you harvest on this card. You cannot remove it but it still counts. During scoring, you get 1/2/3 <SCORE> for 2/4/6 <GRAIN> on this card."],
    cost: {},
    extraVp: true,
    players: "4+",
    implemented: true,
  },
  impl: cardImpl,
})

export const G153_HenKeeper_impl = G153_HenKeeper.impl
