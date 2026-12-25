import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import type { ActionFlow, PlayerState } from '../../contract/types'
import { getStoredResource } from '../helpers/card-storage'
import { payGainActionFlow } from '../helpers/pay-gain-node'

const CARD_ID = 'F103_SailboatConstructor'

const piles = { wood: { wood: 3 }, clay: { clay: 3 }, stone: { stone: 2 }, grain: { grain: 1, vegetable: 1 } }
type Stack = keyof typeof piles
const shop = (keys: Stack[], price: number): ActionFlow[] => {
  if (!keys.length) return []
  const children = keys.map(key => payGainActionFlow({
    cardId: CARD_ID, cost: { food: price }, choiceLabelKey: 'resources.' + key,
    followUp: [
      { type: 'leaf', sourceCard: CARD_ID, actionId: 'take-from-card', params: piles[key] },
      ...shop(keys.filter(k => k !== key), price + 1),
    ],
  }))
  return [children.length === 1 ? { ...children[0]!, optional: true } : { type: 'xor', optional: true, children }]
}
const available = (player: PlayerState) => (Object.keys(piles) as Stack[]).filter(key => getStoredResource(player, CARD_ID, key) > 0)

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: () => ({ type: 'leaf', sourceCard: CARD_ID, actionId: 'store-on-card', params: Object.assign({}, ...Object.values(piles)) }),
    onHarvestFieldPhase: (_s, p) => p.resources.food >= 2 ? shop(available(p), 2)[0] : undefined,
  },
} satisfies CardImpl

export const F103_SailboatConstructor = defineOccupationCard({
  meta: {
    id: "F103_SailboatConstructor",
    name: "Sailboat Constructor",
    deck: "F",
    number: 103,
    category: "GOODS_PROVIDER",
    desc: [
      "Place 4 stacks on this card: 3 <WOOD>, 3 <CLAY>, 2 <STONE>, 1 <GRAIN> & <VEGETABLE>",
      "In each Field Phase, you can buy stacks paying 2/3/4/5 <FOOD> for the 1st/2nd/3rd/4th one you buy.",
    ],
    cost: {},
    players: "1+",
    implemented: true,
  },
  presentation: { counters: ['wood', 'clay', 'stone', 'grain', 'vegetable'] },
  impl: cardImpl,
})

export const F103_SailboatConstructor_impl = F103_SailboatConstructor.impl
