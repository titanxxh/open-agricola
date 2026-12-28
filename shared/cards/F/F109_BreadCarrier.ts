import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import { getCardDefinitionById, playerHasCardCapability } from '../helpers/card-type'
import { isCardFlagged, readCardExtraData } from '../helpers/card-state'
import { ownerSpecialEffect } from '../helpers/action-space-tokens'
import { futureMeeplesNode } from '../../actions/effects/internal/future-meeples'
import type { ActionFlow } from '../../contract/types'
import { createEventQuery } from '../../events/query'
import type { CardPlayedEvent } from '../../contract/events'

const CARD_ID = 'F109_BreadCarrier'
const OVEN_BUILT_KEY = 'ovenBuilt'

const builtOven = (e: CardPlayedEvent) => getCardDefinitionById(e.cardId)?.ovenIdentity === true

const schedule = (playerId: string, round: number): ActionFlow | undefined => {
  if (round >= 14) return
  return { type: 'seq', targetPlayerId: playerId, children: [
    { type: 'leaf', sourceCard: CARD_ID, actionId: 'special-effect', params: { kind: 'set-flag', flag: true } },
    futureMeeplesNode({ cardId: CARD_ID, playerId, startRound: round + 1, count: 14 - round, resources: { food: 1 } }),
  ] }
}

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: (s, p) => {
      if (s.players.some(q => readCardExtraData(q, CARD_ID, OVEN_BUILT_KEY) || playerHasCardCapability(q, 'ovenIdentity'))) return schedule(p.id, s.round)
    },
  },
  listeners: [{
    id: CARD_ID, cardIds: [CARD_ID], zones: ['hand', 'played'], actions: ['improvement'], phases: ['after'], scope: 'any', mandatory: true,
    handler: ctx => {
      const p = ctx.ownerPlayer ?? ctx.player
      if (isCardFlagged(p, CARD_ID) || !createEventQuery(ctx.ownActionEvents ?? ctx.actionEvents ?? []).has('card.played', builtOven)) return
      if (ctx.ownerCardZone === 'hand') return {
        sourceCard: CARD_ID, countCardUse: false,
        flow: ownerSpecialEffect(CARD_ID, p.id, { kind: 'set-extra-data', key: OVEN_BUILT_KEY, value: true, silent: true }),
      }
      const flow = schedule(p.id, ctx.state.round)
      if (flow) return { sourceCard: CARD_ID, flow }
    },
  }],
} satisfies CardImpl

export const F109_BreadCarrier = defineOccupationCard({
  meta: {
    id: "F109_BreadCarrier",
    name: "Bread Carrier",
    deck: "F",
    number: 109,
    category: "FOOD_PROVIDER",
    desc: ["Once this game, when any player has built an Oven, place 1 <FOOD> on each remaining Round space. At the start of these Rounds, you get the <FOOD>."],
    cost: {},
    players: "1+",
    implemented: true,
    placesFutureRoundGoods: true,
  },
  impl: cardImpl,
})

export const F109_BreadCarrier_impl = F109_BreadCarrier.impl
