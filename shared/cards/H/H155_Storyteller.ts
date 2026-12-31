import { defineOccupationCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import { isTravelingPlayersSpaceId } from '../helpers/action-space-categories'
import { returnToSpaceThenGainFlow } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'H155_Storyteller'
const OFFERS = [
  { gain: { vegetable: 1 }, food: 1 },
  { gain: { boar: 1 }, food: 1 },
  { gain: { cattle: 1 }, food: 2 },
] as const

const listener: CardListenerRegistration = {
  id: 'H155-storyteller-immediately-after-traveling-players',
  cardIds: [CARD_ID],
  phases: ['immediatelyAfter'],
  actionSpaces: 'all',
  handler: ({ player, space }) => {
    if (!isTravelingPlayersSpaceId(space.id)) return
    const offers = OFFERS.filter(offer => offer.food <= player.resources.food)
    if (offers.length === 0) return
    return {
      flow: {
        type: 'xor',
        optional: true,
        children: offers.map(({ gain, food }) =>
          ({ ...returnToSpaceThenGainFlow({ cardId: CARD_ID, targetSpaceId: space.id, cost: { food }, gain }).flow, optional: false })),
      },
      sourceCard: CARD_ID,
    }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const H155_Storyteller = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Storyteller",
    deck: "H",
    number: 155,
    category: "GOODS_PROVIDER",
    desc: ["Immediately after each time you use the __Traveling Players__ accumulation space, you can buy exactly 1 <VEGETABLE>/<PIG>/<CATTLE> for 1/1/2 <FOOD>. If you do, place the <FOOD> on the accumulation space."],
    cost: {},
    players: "4+",
  },
  impl: cardImpl,
})

export const H155_Storyteller_impl = H155_Storyteller.impl
