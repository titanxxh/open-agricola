import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import { TRAVELING_PLAYERS_SPACE_IDS } from '../helpers/action-space-categories'
import { getActionStableConstructions } from '../helpers/construction-events'
import { getAvailableStableSupplyCount } from '../../domain/supply-tokens'
import { createEventQuery } from '../../events/query'
import { getActionDefinition } from '../../actions/index'
import { isActionDoableInFlowContext } from '../../actions/flow'
import { stablesAction } from '../../actions/effects/stables'
import type { ActionFlow, PlayerState } from '../../contract/types'

const CARD_ID = 'H149_FoundingFather'

const marked = (p: PlayerState) => p.cardStates[CARD_ID]?.counters?.stable ?? 0
const spend = (amount: number): ActionFlow => ({
  type: 'leaf', sourceCard: CARD_ID, actionId: 'consume-card-counter', params: { counter: 'stable', amount },
})

const cardImpl = {
  listeners: [{
    id: CARD_ID + '-mark', cardIds: [CARD_ID], actionSpaces: [...TRAVELING_PLAYERS_SPACE_IDS],
    phases: ['before'], scope: 'opponent', mandatory: true, beforeAdmission: 'triggerOnly',
    handler: ({ ownerPlayer, state }) => {
      if (!ownerPlayer || marked(ownerPlayer) >= getAvailableStableSupplyCount(state, ownerPlayer)) return
      return { sourceCard: CARD_ID, flow: { type: 'leaf', actionId: 'special-effect', sourceCard: CARD_ID,
        targetPlayerId: ownerPlayer.id, params: { kind: 'increment-counter', key: 'stable', amount: 1 } } }
    },
  }, {
    id: CARD_ID + '-free', cardIds: [CARD_ID], actions: ['improvement'], phases: ['after'],
    handler: ctx => {
      if (!marked(ctx.player) || !getAvailableStableSupplyCount(ctx.state, ctx.player)) return
      const play = createEventQuery(ctx.ownActionEvents ?? ctx.actionEvents ?? [])
      if (!play.has('card.played') && !play.has('card.passed')) return
      const stable = { type: 'leaf' as const, actionId: 'stables', sourceCard: CARD_ID, optional: true,
        actionContext: { max: 1, exactCost: { wood: 0, max: 1 }, trueAction: false } }
      if (!isActionDoableInFlowContext({ ...stable, state: ctx.state, player: ctx.player, actionHooks: ctx.actionHooks,
        action: stablesAction, space: ctx.space, resolveAction: getActionDefinition })) return
      return { sourceCard: CARD_ID, flow: stable }
    },
  }, {
    id: CARD_ID + '-used', cardIds: [CARD_ID], actions: ['stables'], phases: ['immediatelyAfter'], mandatory: true,
    handler: ctx => {
      const count = getActionStableConstructions(ctx, ctx.player.id).length
      const marks = marked(ctx.player)
      if (!count || !marks) return
      const min = ctx.sourceCard === CARD_ID ? 1 : Math.max(0, marks - getAvailableStableSupplyCount(ctx.state, ctx.player))
      const max = Math.min(marks, count)
      if (min >= max) return { sourceCard: CARD_ID, flow: spend(max) }
      const choices = Array.from({ length: max - Math.max(min, 1) + 1 }, (_, i) => spend(Math.max(min, 1) + i))
      return { sourceCard: CARD_ID, flow: choices.length === 1 ? { ...choices[0]!, optional: true }
        : { type: 'xor', children: choices, optional: !min } }
    },
  }],
} satisfies CardImpl

export const H149_FoundingFather = defineOccupationCard({
  meta: {
    id: "H149_FoundingFather",
    name: "Founding Father",
    deck: "H",
    number: 149,
    category: "FARM_PLANNER",
    desc: ["Each time another player uses the __Traveling Players__ accumulation space, mark 1 <STABLE> in your supply. Each time you build or play an Improvement, you can build 1 marked <STABLE> at no cost."],
    cost: {},
    players: "4+",
    implemented: true,
  },
  presentation: { counters: ['stable'] },
  impl: cardImpl,
})

export const H149_FoundingFather_impl = H149_FoundingFather.impl
