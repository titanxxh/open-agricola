import { defineMinorCard } from '../card-source'
import type { CardListenerRegistration, CardListenerContext } from '../card-listeners'
import type { ActionHookResult } from '../../actions/hooks'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'G042_HarvestTotem'

const listener: CardListenerRegistration = {
  id: 'G042-harvest-totem-after-occupation',
  cardIds: [CARD_ID],
  phases: ['after'],
  actions: ['occupation'],
  handler: (_context: CardListenerContext): ActionHookResult | void =>
    ({ flow: gainLeaf(CARD_ID, { boar: 1 }), sourceCard: CARD_ID }),
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const G042_HarvestTotem = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Harvest Totem",
    deck: "G",
    number: 42,
    category: "GOODS_PROVIDER",
    desc: ["Each time after you play an Occupation, you get 1 <PIG>."],
    cost: { wood: 1 },
    vp: 1,
    prerequisite: "1 Grain Field",
  },
  impl: cardImpl,
})

export const G042_HarvestTotem_impl = G042_HarvestTotem.impl
