import { defineOccupationCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import type { PlayerState } from '../../contract/types'
import { getLogicalFields } from '../helpers/card-field'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'G110_UniversalEducator'

const plantedFieldFood = (player: PlayerState) => {
  const food = getLogicalFields(player).filter(field => field.stacks.length > 0).length
  return food > 0 ? gainLeaf(CARD_ID, { food }) : undefined
}

const listener: CardListenerRegistration = {
  id: 'G110-universal-educator-after-occupation',
  cardIds: [CARD_ID],
  phases: ['after'],
  actions: ['occupation'],
  handler: context => {
    const flow = plantedFieldFood(context.player)
    return flow ? { flow, sourceCard: CARD_ID } : undefined
  },
}

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: (_state, player) => plantedFieldFood(player),
  },
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const G110_UniversalEducator = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Universal Educator",
    deck: "G",
    number: 110,
    category: "FOOD_PROVIDER",
    desc: ["Each time after you play an Occupation (including this one), you get an amount of <FOOD> equal to the number of planted <FIELD> that you have."],
    cost: {},
    players: "1+",
  },
  impl: cardImpl,
})

export const G110_UniversalEducator_impl = G110_UniversalEducator.impl
