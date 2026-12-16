import { defineMinorCard } from '../card-source'
import type { CardListenerContext, CardListenerRegistration } from '../card-listeners'
import type { ActionHookResult } from '../../actions/hooks'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'
import { readActionSnapshotExtraData } from '../helpers/action-snapshot'

const CARD_ID = 'M099_HealingClay'

const usedSickWorker = (context: CardListenerContext): boolean => {
  const player = context.ownerPlayer ?? context.player
  const sick = new Set(player.sickWorkerIds ?? [])
  const workerId = context.actionContext?.workerId ?? context.actionContext?.placedWorkerId
    ?? (context.actionSpaceUse?.newPlacement === true
      ? readActionSnapshotExtraData<string>(player, 'placedWorkerId')
      : undefined)
  return typeof workerId === 'string' && sick.has(workerId)
}

const listener: CardListenerRegistration = {
  id: 'M099-healing-clay-before-infirmary',
  cardIds: [CARD_ID],
  phases: ['before'],
  actionSpaces: ['moor-infirmary'],
  mandatory: true,
  handler: (context: CardListenerContext): ActionHookResult | void => {
    if (context.space?.id !== 'moor-infirmary' || !usedSickWorker(context)) return
    return { flow: gainLeaf(CARD_ID, { food: 1 }), sourceCard: CARD_ID }
  },
}

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: () => gainLeaf(CARD_ID, { food: 1 }),
  },
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const M099_HealingClay = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Healing Clay",
    deck: "M",
    number: 99,
    category: "FOOD_PROVIDER",
    desc: [
        "When you play this card, you immediately get 1 <FOOD>. Each time you use the __space:moor-infirmary|Infirmary__ action space with a person lying in bed, you get 1 additional <FOOD>."
    ],
    cost: {
        "clay": 1
    },
    vp: 1,
    implemented: true,
    requiresFarmersOfTheMoor: true,
  },
  impl: cardImpl,
})

export const M099_HealingClay_impl = M099_HealingClay.impl
