import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import { getCardStack } from '../helpers/card-state'
import type { ActionFlow } from '../../contract/types'

const CARD_ID = 'F125_Stroller'

const materials = ['wood', 'clay', 'reed', 'stone']
const allowed = (stack: string[]) => {
  const missing = materials.filter(item => !stack.includes(item))
  return missing.length === 6 - stack.length ? missing : materials
}
const pick = (stack: string[]): ActionFlow => ({
  type: 'leaf', actionId: 'emit-choice', sourceCard: CARD_ID,
  params: { options: allowed(stack).map(value => ({ value, labelKey: 'resources.' + value })) },
})

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: () => pick([]),
    resolveChoice: (_state, p, item) => {
      const stack = getCardStack(p, CARD_ID)
      if (stack.length >= 6 || !allowed(stack).includes(item)) return
      const next = [...stack, item]
      return {
        type: 'seq',
        children: [
          { type: 'leaf', actionId: 'push-to-card-stack', sourceCard: CARD_ID, params: { item } },
          ...(next.length < 6 ? [pick(next)] : []),
        ],
      }
    },
    onStartHarvestFieldPhase: (_state, player) => getCardStack(player, CARD_ID).length
      ? { type: 'leaf', actionId: 'pop-card-stack', sourceCard: CARD_ID } : undefined,
  },
} satisfies CardImpl

export const F125_Stroller = defineOccupationCard({
  meta: {
    id: "F125_Stroller",
    name: "Stroller",
    deck: "F",
    number: 125,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Pile 6 Building Resources of your choice on this card, in any order, including at least 1 of each type. At the start of the Field Phase of each Harvest, you get the top Good."],
    cost: {},
    players: "1+",
    implemented: true,
  },
  presentation: { stack: true },
  impl: cardImpl,
})

export const F125_Stroller_impl = F125_Stroller.impl
