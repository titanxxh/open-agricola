import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { ActionFlow } from '../../contract/types'

const CARD_ID = 'G065_Lorelei'

const cardImpl = {
  listeners: [{
    id: CARD_ID, cardIds: [CARD_ID], actionSpaces: ['fishing'], scope: 'any', phases: ['before'], beforeAdmission: 'triggerOnly',
    handler: ({ player, ownerPlayer }) => {
      const owner = ownerPlayer ?? player
      if (!owner.resources.food) return
      const gain = gainLeaf(CARD_ID, { grain: 1 })
      const flow: ActionFlow = owner.id === player.id ? { ...gain, optional: true } : {
        type: 'seq', targetPlayerId: owner.id, optional: true,
        children: [{
          type: 'leaf', actionId: 'gain', sourceCard: CARD_ID,
          params: { food: 1, payerId: owner.id, recipientPlayerId: player.id },
        }, gain],
      }
      return { sourceCard: CARD_ID, flow }
    },
  }],
} satisfies CardImpl

export const G065_Lorelei = defineMinorCard({
  meta: {
    id: "G065_Lorelei",
    name: "Lorelei",
    deck: "G",
    number: 65,
    category: "CROP_PROVIDER",
    desc: ["Each time any player (including you) uses the __Fishing__ accumulation space, you can pay them 1 <FOOD> to get 1 <GRAIN>."],
    cost: { stone: 1 },
    vp: 1,
    implemented: true,
  },
  impl: cardImpl,
})

export const G065_Lorelei_impl = G065_Lorelei.impl
