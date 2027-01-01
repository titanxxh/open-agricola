import { defineMinorCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import { isCardFlagged } from '../helpers/card-state'
import { canStartAfterFee } from '../helpers/granted-action'
import { payLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'W020_CanalBlueprint'
const FEE = { food: 1 }
const CANALS = { actionId: 'build-canals', actionContext: { exactCost: { max: 2 } } }

const listener: CardListenerRegistration = {
  id: 'W020-canal-blueprint-before-irrigation',
  cardIds: [CARD_ID],
  phases: ['before'],
  beforeAdmission: 'triggerOnly',
  actionSpaces: ['irrigation'],
  handler: ({ state, player, actionHooks }) => {
    if (isCardFlagged(player, CARD_ID)) return
    if (!canStartAfterFee({ cardId: CARD_ID, fee: FEE, ...CANALS }, state, player, actionHooks)) return
    return {
      sourceCard: CARD_ID,
      flow: {
        type: 'seq',
        optional: true,
        children: [
          payLeaf({ cardId: CARD_ID, cost: FEE }),
          { type: 'leaf', actionId: 'special-effect', sourceCard: CARD_ID, params: { kind: 'set-flag', flag: true } },
          { type: 'leaf', ...structuredClone(CANALS), sourceCard: CARD_ID },
        ],
      },
    }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W020_CanalBlueprint = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Canal Blueprint",
    deck: "W",
    number: 20,
    category: "FARM_PLANNER",
    desc: ["Once this game, when you use the __Irrigation__ action space, you can pay 1 <FOOD> to immediately build 2 additional Canals."],
    cost: { wood: 2 },
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W020_CanalBlueprint_impl = W020_CanalBlueprint.impl
