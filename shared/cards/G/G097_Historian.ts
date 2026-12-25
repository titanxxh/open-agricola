import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import { getStoredResource } from '../helpers/card-storage'
import { payLeaf } from '../helpers/pay-gain-node'
import type { ActionFlow } from '../../contract/types'
import { hasPlayableOccupationChoice } from '../../actions/effects/occupation'

const CARD_ID = 'G097_Historian'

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
      if (!choices.length || !hasPlayableOccupationChoice(s, p, CARD_ID, { exactCost: {} }, ctx?.actionHooks)) return
      const children = choices.map((counter): ActionFlow => ({
        type: 'leaf', sourceCard: CARD_ID, actionId: 'consume-card-counter',
        choiceLabelKey: 'resources.' + counter, params: { counter, amount: 1 },
      }))
      return {
        type: 'seq', optional: true, children: [
          children.length === 1 ? children[0]! : { type: 'xor', children },
          { type: 'leaf', actionId: 'occupation', sourceCard: CARD_ID, params: { exactCost: {} } },
        ],
      }
    },
  },
} satisfies CardImpl

export const G097_Historian = defineOccupationCard({
  meta: {
    id: "G097_Historian",
    name: "Historian",
    deck: "G",
    number: 97,
    category: "ACTIONS_BOOSTER",
    desc: ["Place up to 4 different Building Resources from your supply here. At the start of each Harvest, you can discard one to play an Occupation without paying an Occupation cost."],
    cost: {},
    players: "1+",
    implemented: true,
  },
  presentation: { counters: ['wood', 'clay', 'reed', 'stone'] },
  impl: cardImpl,
})

export const G097_Historian_impl = G097_Historian.impl
