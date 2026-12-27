import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { getCardDefinitionById, playerHasCardCapability } from '../helpers/card-type'
import { ownerSpecialEffect } from '../helpers/action-space-tokens'
import { readCardExtraData } from '../helpers/card-state'
import { gainLeaf } from '../helpers/pay-gain-node'
import { createEventQuery } from '../../events/query'
import type { CardPlayedEvent } from '../../contract/events'
import type { GameState, ActionFlow } from '../../contract/types'

const CARD_ID = 'H052_Flagon'
const WELL_BUILT_KEY = 'wellBuilt'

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
    onBuy: (s, p) => {
      if (readCardExtraData(p, CARD_ID, WELL_BUILT_KEY) || s.players.some(q => playerHasCardCapability(q, 'wellIdentity'))) return reward(s, p.id)
    },
  },
  listeners: [{
    id: CARD_ID, cardIds: [CARD_ID], zones: ['hand', 'played'], actions: ['improvement'], phases: ['after'], scope: 'any', mandatory: true,
    handler: ctx => {
      if (!createEventQuery(ctx.ownActionEvents ?? ctx.actionEvents ?? []).has('card.played', well)) return
      const owner = (ctx.ownerPlayer ?? ctx.player).id
      if (ctx.ownerCardZone === 'hand') return {
        sourceCard: CARD_ID, countCardUse: false,
        flow: ownerSpecialEffect(CARD_ID, owner, { kind: 'set-extra-data', key: WELL_BUILT_KEY, value: true, silent: true }),
      }
      return { sourceCard: CARD_ID, flow: reward(ctx.state, owner) }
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
