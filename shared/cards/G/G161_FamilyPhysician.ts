import { defineOccupationCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import { gainLeaf } from '../helpers/pay-gain-node'
import { getAdjacentBoardActionSpaceIds } from '../helpers/round-action-topology'
import type { CardImpl } from '../registry'

const CARD_ID = 'G161_FamilyPhysician'

const listener: CardListenerRegistration = {
  id: 'G161-family-physician-before-surrounded-space',
  cardIds: [CARD_ID],
  phases: ['before'],
  actionSpaces: 'all',
  handler: ({ state, player, space }) => {
    if (!space) return
    const neighbors = getAdjacentBoardActionSpaceIds(state, space.id)
    const occupied = state.actionSpaces.filter(candidate => neighbors.includes(candidate.id)
      && candidate.takenBy.some(worker => worker.playerId !== player.id)).length
    if (occupied < 2) return
    const gain = occupied === 2 ? { food: 1 } : occupied === 3 ? { grain: 1 } : { vegetable: 1 }
    return { flow: gainLeaf(CARD_ID, gain), sourceCard: CARD_ID }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const G161_FamilyPhysician = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Family Physician",
    deck: "G",
    number: 161,
    category: "CROP_PROVIDER",
    desc: ["Each time before you use an action space that is orthogonally adjacent to 2/3/4+ action spaces occupied by other players, you get 1 <FOOD>/<GRAIN>/<VEGETABLE>."],
    cost: {},
    players: "4+",
  },
  impl: cardImpl,
})

export const G161_FamilyPhysician_impl = G161_FamilyPhysician.impl
