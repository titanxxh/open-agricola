import { defineMinorCard } from '../card-source'
import { createEventQuery } from '../../events/query'
import type { CardListenerRegistration } from '../card-listeners'
import { bonusVpLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'G037_FleeceFactory'
const listener: CardListenerRegistration = {
  id: 'G037-fleece-factory-after-breed',
  cardIds: [CARD_ID],
  phases: ['after'],
  actions: ['breed'],
  handler: context => {
    const bredSheep = createEventQuery(context.actionEvents ?? context.transactionEvents).has('farm.animalBred', event =>
      (event.targetPlayerId ?? event.actorPlayerId) === context.player.id && (event.animals.sheep ?? 0) > 0)
    if (!bredSheep) return
    return { flow: bonusVpLeaf(CARD_ID), sourceCard: CARD_ID }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const G037_FleeceFactory = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Fleece Factory",
    deck: "G",
    number: 37,
    category: "POINTS_PROVIDER",
    desc: ["Each time you breed <SHEEP>, you also get 1 <SCORE>."],
    cost: { wood: 2, stone: 2 },
    vp: 1,
    extraVp: true,
    prerequisite: "2 Occupations",
    occupationPrerequisites: { min: 2 },
  },
  presentation: { counters: ['bonusVp'] },
  impl: cardImpl,
})

export const G037_FleeceFactory_impl = G037_FleeceFactory.impl
