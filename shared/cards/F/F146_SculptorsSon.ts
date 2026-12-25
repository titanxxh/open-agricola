import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import type { PlayerState, Resource } from '../../contract/types'
import { createEventQuery } from '../../events/query'
import { playerHasCardCapability } from '../helpers/card-type'
import { BASKETMAKER_IDS } from '../helpers/major-copies'
import { gainLeaf } from '../helpers/pay-gain-node'

const CARD_ID = 'F146_SculptorsSon'
const BONUSES: { good: keyof Resource; amount: number; owned: (player: PlayerState) => boolean }[] = [
  { good: 'wood', amount: 2, owned: player => playerHasCardCapability(player, 'joineryIdentity') },
  { good: 'clay', amount: 2, owned: player => playerHasCardCapability(player, 'potteryIdentity') },
  { good: 'reed', amount: 1, owned: player => player.improvements.some(id => BASKETMAKER_IDS.includes(id)) },
]

const cardImpl = {
  listeners: [{
    id: CARD_ID, cardIds: [CARD_ID], actionSpaces: 'all', phases: ['after'], mandatory: true,
    handler: ({ player, space, actionSpaceUse, ownActionEvents, actionEvents }) => {
      if (!actionSpaceUse?.personUse) return
      const received = new Set(createEventQuery(ownActionEvents ?? actionEvents ?? []).filter('resource.moved')
        .filter(event => event.from.kind === 'actionSpace' && event.from.spaceId === space.id
          && event.to.kind === 'player' && event.to.playerId === player.id)
        .flatMap(event => Object.entries(event.resources).flatMap(([good, amount]) => (amount ?? 0) > 0 ? [good] : [])))
      const bonus = BONUSES.find(({ good, owned }) => received.size === 1 && received.has(good) && owned(player))
      if (bonus) return { sourceCard: CARD_ID, flow: gainLeaf(CARD_ID, { [bonus.good]: bonus.amount }) }
    },
  }],
} satisfies CardImpl

export const F146_SculptorsSon = defineOccupationCard({
  meta: {
    id: "F146_SculptorsSon",
    name: "Sculptor's Son",
    deck: "F",
    number: 146,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Each time you get only <WOOD>/<CLAY>/<REED> with a Person while having the Joinery/Pottery/Basketmaker's Workshop or an upgrade thereof, you get an additional 2 <WOOD>/2 <CLAY>/1 <REED>."],
    cost: {},
    players: "3+",
    implemented: true,
  },
  impl: cardImpl,
})
