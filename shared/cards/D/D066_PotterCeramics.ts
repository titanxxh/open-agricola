import { defineMinorCard } from '../card-source'
import type { CardListenerRegistration, CardListenerContext } from '../card-listeners'
import type { ActionHookPhase, ActionHookResult } from '../../actions/hooks'
import { payLeaf, gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'
import { bakeBreadAction } from '../../actions/effects/bake-bread'
import { evaluateWithGrantedResources } from '../helpers/reserved-resources'

const CARD_ID = 'D066_PotterCeramics'

const canBakeAfterExchange = ({ state, player }: CardListenerContext) =>
  evaluateWithGrantedResources(state, player, { clay: -1, grain: 1 }, bakeBreadAction.canBeExecutedByPlayer)

const beforeBakeListener: CardListenerRegistration = {
  id: 'D66-potter-ceramics-before-bake',
  cardIds: [CARD_ID],
  phases: ['before' as ActionHookPhase],
  actions: ['bake-bread'],
  handler: (context: CardListenerContext): ActionHookResult | void => {
    if (!canBakeAfterExchange(context)) return
    return {
      flow: {
        type: 'seq' as const,
        optional: true,
        children: [
          payLeaf({ cardId: CARD_ID, cost: { clay: 1 } }),
          gainLeaf(CARD_ID, { grain: 1 }),
        ],
      },
      sourceCard: CARD_ID,
    }
  },
}

const isDoableListener: CardListenerRegistration = {
  id: 'D66-potter-ceramics-isdoable-bake',
  cardIds: [CARD_ID],
  phases: ['isDoable' as ActionHookPhase],
  actions: ['bake-bread'],
  handler: (context: CardListenerContext): ActionHookResult | void => {
    if (context.doable) return
    if (context.actionContext?.skipBeforeTriggers === true) return
    if ((context.player.resources.clay ?? 0) < 1) return
    if (canBakeAfterExchange(context)) return { doable: true }
  },
}

const cardImpl = {
  listeners: [beforeBakeListener, isDoableListener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const D066_PotterCeramics = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Potter Ceramics",
    deck: "D",
    number: 66,
    category: "CROP_PROVIDER",
    desc: ["Each time before you take a __Bake Bread__ action, you can exchange 1 <CLAY> for 1 <GRAIN>."],
    cost: {},
  },
  impl: cardImpl,
})

export const D066_PotterCeramics_impl = D066_PotterCeramics.impl
