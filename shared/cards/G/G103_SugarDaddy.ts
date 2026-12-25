import { defineOccupationCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import { goodsForState } from '../helpers/goods'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'
import type { ActionFlow, GameState, PlayerState } from '../../contract/types'

const CARD_ID = 'G103_SugarDaddy'
const chooseGood = (state: GameState, player: PlayerState): ActionFlow | undefined => player.houseType === 'stone'
  ? { type: 'xor', children: goodsForState(state).map(good => gainLeaf(CARD_ID, { [good]: 1 })) }
  : undefined
const listener: CardListenerRegistration = {
  id: 'G103-sugar-daddy-after-occupation',
  cardIds: [CARD_ID],
  phases: ['after'],
  actions: ['occupation'],
  handler: ({ state, player }) => {
    const flow = chooseGood(state, player)
    return flow ? { flow, sourceCard: CARD_ID } : undefined
  },
}

const cardImpl = {
  listeners: [listener],
  effect: {
    id: CARD_ID,
    onBuy: chooseGood,
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const G103_SugarDaddy = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Sugar Daddy",
    deck: "G",
    number: 103,
    category: "GOODS_PROVIDER",
    desc: ["Once you live in a Stone House, each time after you play an Occupation (including this one, if applicable), you get 1 Good of your choice."],
    cost: {},
    players: "1+",
  },
  impl: cardImpl,
})

export const G103_SugarDaddy_impl = G103_SugarDaddy.impl
