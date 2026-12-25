import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import type { ActionFlow, Resource } from '../../contract/types'

const CARD_ID = 'G006_BarteringShack'

const animals = ['sheep', 'boar', 'cattle'] as const
const materials = ['wood', 'clay', 'reed', 'stone'] as const

const bundles = (n: number, start = 0, goods: Partial<Resource> = {}): Partial<Resource>[] =>
  n === 0 ? [goods] : materials.slice(start).flatMap((key, i) =>
    bundles(n - 1, start + i, { ...goods, [key]: (goods[key] ?? 0) + 1 }))

const cardImpl = {
  prerequisiteCheck: p => animals.some(key => p.resources[key] > 0),
  effect: {
    id: CARD_ID,
    onBuy: (_s, p) => ({
      type: 'xor',
      children: animals.flatMap((key, index) => p.resources[key] > 0 ? bundles(index + 2).map((to): ActionFlow => ({
        type: 'leaf', actionId: 'exchange', sourceCard: CARD_ID,
        actionContext: { directTrade: { from: { [key]: 1 }, to, sourceId: CARD_ID } },
      })) : []),
    }),
  },
} satisfies CardImpl

export const G006_BarteringShack = defineMinorCard({
  meta: {
    id: "G006_BarteringShack",
    name: "Bartering Shack",
    deck: "G",
    number: 6,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Immediately exchange 1 <SHEEP>/<PIG>/<CATTLE> for 2/3/4 Building Resources of your choice."],
    cost: {},
    prerequisite: "1 Animal",
    passing: true,
    implemented: true,
  },
  impl: cardImpl,
})

export const G006_BarteringShack_impl = G006_BarteringShack.impl
