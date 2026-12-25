import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { getCardDefinitionById, playerHasCardCapability } from '../helpers/card-type'
import { gainLeaf } from '../helpers/pay-gain-node'
import { createEventQuery } from '../../events/query'
import type { CardPlayedEvent } from '../../contract/events'
import type { GameState, ActionFlow } from '../../contract/types'

const CARD_ID = 'H052_Flagon'

const well = (e: CardPlayedEvent) =>
  Boolean(getCardDefinitionById(e.cardId)?.wellIdentity ||
    (e.payment.returnedCardId && getCardDefinitionById(e.payment.returnedCardId)?.wellIdentity))

const reward = (s: GameState, owner: string): ActionFlow => ({
  type: 'seq', children: s.players.map(p => ({
    ...gainLeaf(CARD_ID, { food: p.id === owner ? 4 : 1 }), targetPlayerId: p.id,
  })),
})

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: (s, p, _, ctx) => {
      if (createEventQuery([...s.events, ...ctx?.transactionEvents ?? []]).has('card.played', well)
        || s.players.some(q => playerHasCardCapability(q, 'wellIdentity'))) return reward(s, p.id)
    },
  },
  listeners: [{
    id: CARD_ID, cardIds: [CARD_ID], actions: ['improvement'], phases: ['after'], scope: 'any', mandatory: true,
    handler: ctx => {
      if (!createEventQuery(ctx.ownActionEvents ?? ctx.actionEvents ?? []).has('card.played', well)) return
      return { sourceCard: CARD_ID, flow: reward(ctx.state, (ctx.ownerPlayer ?? ctx.player).id) }
    },
  }],
} satisfies CardImpl

export const H052_Flagon = defineMinorCard({
  meta: {
    id: "H052_Flagon",
    name: "Flagon",
    deck: "H",
    number: 52,
    category: "FOOD_PROVIDER",
    desc: ["Each time someone builds or upgrades a Well, you get 4 <FOOD> and each other player gets 1 <FOOD>, even retroactively but at most once."],
    cost: { clay: 1 },
    implemented: true,
  },
  impl: cardImpl,
})

export const H052_Flagon_impl = H052_Flagon.impl
