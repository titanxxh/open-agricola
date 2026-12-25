import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import { readCardExtraData } from '../helpers/card-state'
import type { ActionFlow } from '../../contract/types'

const CARD_ID = 'F138_LemonTrader'

const materials = ['wood', 'clay', 'stone', 'reed']
const trade = (crop: string, goods: string[], round: number, used: number): ActionFlow => ({
  type: 'seq',
  children: [
    {
      type: 'leaf', actionId: 'exchange', sourceCard: CARD_ID,
      actionContext: {
        directTrade: { from: { [crop]: 1 }, to: Object.fromEntries(goods.map(key => [key, 1])), sourceId: CARD_ID },
      },
    },
    { type: 'leaf', actionId: 'special-effect', sourceCard: CARD_ID,
      params: { kind: 'set-extra-data', key: 'usage', value: { round, used: used + 1 } } },
  ],
})

const cardImpl = {
  listeners: [{
    id: CARD_ID + '-trade', cardIds: [CARD_ID], actions: ['anytime'], phases: ['anytime'],
    handler: ({ state, player }) => {
      const usage = readCardExtraData<{ round: number, used: number }>(player, CARD_ID, 'usage')
      const used = usage?.round === state.round ? usage.used : 0
      if (used >= 2) return
      const children: ActionFlow[] = []
      for (const [index, item] of materials.entries()) {
        if (player.resources.grain) children.push(trade('grain', [item], state.round, used))
        if (player.resources.vegetable)
          for (const other of materials.slice(index + 1)) children.push(trade('vegetable', [item, other], state.round, used))
      }
      if (children.length) return { sourceCard: CARD_ID, flow: { type: 'xor', children } }
    },
  }],
} satisfies CardImpl

export const F138_LemonTrader = defineOccupationCard({
  meta: {
    id: "F138_LemonTrader",
    name: "Lemon Trader",
    deck: "F",
    number: 138,
    category: "GOODS_PROVIDER",
    desc: ["Twice per Round, you can use this card to exchange 1 <GRAIN> or <VEGETABLE> from your supply for 1 or 2 different Building Resources of your choice, respectively."],
    cost: {},
    players: "3+",
    implemented: true,
  },
  impl: cardImpl,
})

export const F138_LemonTrader_impl = F138_LemonTrader.impl
