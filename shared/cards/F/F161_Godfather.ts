import { defineOccupationCard } from '../card-source'
import { isSpaceOccupied } from '../../domain/space'
import type { CardListenerRegistration } from '../card-listeners'
import { gainLeaf } from '../helpers/pay-gain-node'
import { getAdjacentBoardActionSpaceIds } from '../helpers/round-action-topology'
import type { CardImpl } from '../registry'

const CARD_ID = 'F161_Godfather'
const WISH_SPACE_IDS = ['wish-children', 'urgent-wish-children', 'modest-wish-children-56']

const listener: CardListenerRegistration = {
  id: 'F161-godfather-before-adjacent-space',
  cardIds: [CARD_ID],
  phases: ['before'],
  actionSpaces: 'all',
  handler: ({ state, space }) => {
    const adjacent = state.actionSpaces.some(entry => WISH_SPACE_IDS.includes(entry.id) && isSpaceOccupied(entry)
      && getAdjacentBoardActionSpaceIds(state, entry.id).includes(space.id))
    if (!adjacent) return
    return { flow: gainLeaf(CARD_ID, { grain: 1 }), sourceCard: CARD_ID }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const F161_Godfather = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Godfather",
    deck: "F",
    number: 161,
    category: "CROP_PROVIDER",
    desc: ["Immediately before each time you use an action space that is orthogonally adjacent to an occupied __Wish for Children__ action space, you get 1 <GRAIN>."],
    cost: {},
    players: "4+",
  },
  impl: cardImpl,
})

export const F161_Godfather_impl = F161_Godfather.impl
