import { defineMinorCard } from '../card-source'
import type { CardListenerContext } from '../card-listeners'
import type { CardImpl } from '../registry'
import type { ActionFlow, PlayerState } from '../../contract/types'
import { readCardExtraData } from '../helpers/card-state'
import { gainLeaf } from '../helpers/pay-gain-node'

const CARD_ID = 'H056_MinimumWage'

const wage = (player: PlayerState, round: number): ActionFlow | undefined => {
  if (player.resources.food > 0 || (readCardExtraData<number>(player, CARD_ID, 'paidRound') ?? 0) >= round) return
  return { type: 'seq', children: [
    { type: 'leaf', actionId: 'special-effect', sourceCard: CARD_ID, targetPlayerId: player.id, params: { kind: 'set-extra-data', key: 'paidRound', value: round } },
    { ...gainLeaf(CARD_ID, { food: 1 }), targetPlayerId: player.id },
  ] }
}

const onSupplyChange = ({ state, player, ownerPlayer }: CardListenerContext) => {
  const flow = wage(ownerPlayer ?? player, state.round)
  return flow && { sourceCard: CARD_ID, flow }
}

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: (state, player) => wage(player, state.round),
    onBeforeStartOfTurn: (_state, player, ctx) =>
      ctx?.roundPreparation?.kind === 'before-reveal' ? wage(player, ctx.roundPreparation.nextRound) : undefined,
    stageEligibility: {
      onBeforeStartOfTurn: (_state, player, ctx) => ctx.roundPreparation?.kind === 'before-reveal' && player.resources.food < 1,
    },
    onRoundStart: (state, player) => wage(player, state.round),
    onEndHarvestFeedingPhase: (state, player) => wage(player, state.round),
  },
  listeners: [
    { id: `${CARD_ID}-moved`, cardIds: [CARD_ID], events: ['resource.moved'], phases: ['after'], scope: 'any', mandatory: true, handler: onSupplyChange },
    { id: `${CARD_ID}-paid`, cardIds: [CARD_ID], actions: ['pay', 'exchange', 'occupation', 'improvement', 'moor-action'], phases: ['after'], scope: 'any', mandatory: true, handler: onSupplyChange },
  ],
} satisfies CardImpl

export const H056_MinimumWage = defineMinorCard({
  meta: {
    id: "H056_MinimumWage",
    name: "Minimum Wage",
    deck: "H",
    number: 56,
    category: "FOOD_PROVIDER",
    desc: ["Once per Round, when you have no <FOOD> in your supply, you immediately get 1 <FOOD>."],
    cost: {},
    implemented: true,
  },
  impl: cardImpl,
})
