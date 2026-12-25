import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import { getStoredResource } from '../helpers/card-storage'
import { payLeaf } from '../helpers/pay-gain-node'
import type { ActionFlow } from '../../contract/types'
import { plowAction } from '../../actions/effects/plow'

const CARD_ID = 'G090_FieldBarterer'

const materials = ['wood', 'clay', 'reed', 'stone'] as const

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: (_s, p) => {
      const keys = materials.filter(key => p.resources[key] > 0)
      const children = Array.from({ length: 2 ** keys.length - 1 }, (_, i): ActionFlow => {
        const selected = keys.filter((_key, n) => (i + 1) & (1 << n))
        const cost = Object.fromEntries(selected.map(key => [key, 1]))
        return {
          type: 'seq', children: [
            payLeaf({ cardId: CARD_ID, cost }),
            { type: 'leaf', actionId: 'store-on-card', sourceCard: CARD_ID, params: cost },
          ],
        }
      })
      if (children.length) return children.length === 1 ? { ...children[0]!, optional: true }
        : { type: 'xor', optional: true, children }
    },
    onStartHarvest: (s, p, ctx) => {
      const choices = materials.filter(key => getStoredResource(p, CARD_ID, key) > 0)
      if (!choices.length || !plowAction.canBeExecutedByPlayer(s, p, { actionHooks: ctx?.actionHooks })) return
      const children = choices.map((counter): ActionFlow => ({
        type: 'leaf', sourceCard: CARD_ID, actionId: 'consume-card-counter',
        choiceLabelKey: 'resources.' + counter, params: { counter, amount: 1 },
      }))
      return {
        type: 'seq', optional: true, children: [
          children.length === 1 ? children[0]! : { type: 'xor', children },
          { type: 'leaf', actionId: 'plow', sourceCard: CARD_ID, actionContext: { trueAction: false } },
        ],
      }
    },
  },
} satisfies CardImpl

export const G090_FieldBarterer = defineOccupationCard({
  meta: {
    id: "G090_FieldBarterer",
    name: "Field Barterer",
    deck: "G",
    number: 90,
    category: "FARM_PLANNER",
    desc: ["Place up to 4 different Building Resources from your supply on this card. At the start of each Harvest, you can return exactly one to the general supply to plow a <FIELD>."],
    cost: {},
    players: "1+",
    implemented: true,
  },
  presentation: { counters: ['wood', 'clay', 'reed', 'stone'] },
  impl: cardImpl,
})

export const G090_FieldBarterer_impl = G090_FieldBarterer.impl
