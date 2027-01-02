import { defineMinorCard } from '../card-source'
import { getNextConnectedPositions } from '../../domain/farmyard-geometry'
import type { CardListenerRegistration } from '../card-listeners'
import { getActionFarmOperations } from '../helpers/farmyard-events'
import { getActionNewlyEnclosedPastures } from '../helpers/fence-events'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'W063_OrchardFence'

const listener: CardListenerRegistration = {
  id: 'W063-orchard-fence-after-fencing',
  cardIds: [CARD_ID],
  phases: ['immediatelyAfter'],
  actions: ['fence'],
  mandatory: true,
  handler: context => {
    const { player } = context
    const farm = getActionFarmOperations(context)?.find(op => op.kind === 'fence' && op.playerId === player.id)?.after ?? player
    const trees = farm.fruitTrees
    if (!trees?.length) return
    const fruit = getActionNewlyEnclosedPastures(context).filter(tiles => getNextConnectedPositions(tiles, trees).length > 0).length
    if (fruit > 0) return { flow: gainLeaf(CARD_ID, { fruit }), sourceCard: CARD_ID }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W063_OrchardFence = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Orchard Fence",
    deck: "W",
    number: 63,
    category: "CROP_PROVIDER",
    desc: ["Each time you build a Pasture adjacent to one or more Fruit Trees, you immediately get exactly 1 <FRUIT>."],
    cost: {},
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W063_OrchardFence_impl = W063_OrchardFence.impl
