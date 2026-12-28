import { defineOccupationCard } from '../card-source'
import { futureMeeplesNode } from '../../actions/effects/internal/future-meeples'
import type { ActionFlow, GameState, PlayerState } from '../../contract/types'
import type { CardListenerRegistration } from '../card-listeners'
import { readCardExtraData } from '../helpers/card-state'
import { playerHasCardCapability } from '../helpers/card-type'
import type { CardImpl } from '../registry'

const CARD_ID = 'H104_KitchenMaid'
const schedule = (state: GameState, player: PlayerState): ActionFlow | undefined => {
  if (!playerHasCardCapability(player, 'cookingHearthIdentity') || readCardExtraData(player, CARD_ID, 'scheduled')) return
  const rounds = [2, 4, 6, 8, 10, 12, 14].filter(round => round > state.round)
  if (rounds.length === 0) return
  return {
    type: 'seq',
    children: [
      {
        type: 'leaf',
        actionId: 'special-effect',
        sourceCard: CARD_ID,
        params: { kind: 'set-extra-data', key: 'scheduled', value: true },
      },
      {
        ...futureMeeplesNode({
          cardId: CARD_ID,
          playerId: player.id,
          entries: rounds.map((round, index) => ({ round, resources: index % 2 === 0 ? { grain: 1 } : { food: 1 } })),
        }),
        sourceCard: CARD_ID,
      },
    ],
  }
}

const listener: CardListenerRegistration = {
  id: 'H104-kitchen-maid-after-improvement',
  cardIds: [CARD_ID],
  phases: ['after'],
  actions: ['improvement'],
  handler: ({ state, player }) => {
    const flow = schedule(state, player)
    return flow ? { flow, sourceCard: CARD_ID } : undefined
  },
}

const cardImpl = {
  listeners: [listener],
  effect: {
    id: CARD_ID,
    onBuy: schedule,
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const H104_KitchenMaid = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Kitchen Maid",
    deck: "H",
    number: 104,
    category: "GOODS_PROVIDER",
    desc: ["Once you have a Cooking Hearth, alternate placing 1 <GRAIN> and 1 <FOOD> on each remaining even-numbered Round space. At the start of these Rounds, you get the Good."],
    cost: {},
    players: "1+",
    placesFutureRoundGoods: true,
  },
  impl: cardImpl,
})

export const H104_KitchenMaid_impl = H104_KitchenMaid.impl
