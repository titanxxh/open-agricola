import { defineMinorCard } from '../card-source'
import { createEventQuery } from '../../events/query'
import { writeCardInfobox } from '../helpers/card-state'
import { gainLeaf } from '../helpers/pay-gain-node'
import { readWorkPhaseTally, workPhaseTallyListener } from '../helpers/work-phase-tally'
import type { ResourceLocation } from '../../contract/events'
import type { PlayerState, Resource } from '../../contract/types'
import type { QueryableGameEvent } from '../../events/query'
import type { CardImpl } from '../registry'

const CARD_ID = 'A053_Claypipe'
const THRESHOLD = 7
const progress = (amount: number) => `${amount} / ${THRESHOLD}`

const buildingResources = (goods: Partial<Resource>): number =>
  (goods.wood ?? 0) + (goods.clay ?? 0) + (goods.reed ?? 0) + (goods.stone ?? 0)

const buildingResourcesGained = (events: readonly QueryableGameEvent[], owner: PlayerState): number => {
  const isOwner = (location: ResourceLocation) => location.kind === 'player' && location.playerId === owner.id
  const query = createEventQuery(events)
  return query.filter('resource.moved', event => isOwner(event.to) && !isOwner(event.from))
    .reduce((sum, event) => sum + buildingResources(event.resources), 0)
    + query.filter('resource.exchanged', event => isOwner(event.gainedTo))
      .reduce((sum, event) => sum + buildingResources(event.gained), 0)
}

const cardImpl = {
  listeners: [workPhaseTallyListener({
    cardId: CARD_ID,
    actions: ['gain', 'collect', 'receive', 'exchange', 'reap'],
    count: buildingResourcesGained,
    infobox: progress,
  })],
  effect: {
    id: CARD_ID,
    onBuy: (state, player) => {
      writeCardInfobox(player, CARD_ID, progress(readWorkPhaseTally(state, player, CARD_ID)))
    },
    onReturnHome: (state, player) => {
      writeCardInfobox(player, CARD_ID, progress(0))
      return readWorkPhaseTally(state, player, CARD_ID) >= THRESHOLD ? gainLeaf(CARD_ID, { food: 2 }) : undefined
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const A053_Claypipe = defineMinorCard({
  meta: {
    id: "A053_Claypipe",
    name: "Claypipe",
    deck: "A",
    number: 53,
    category: "FOOD_PROVIDER",
    desc: ["In the returning home phase of each round, if you gained at least 7 building resources in the preceding work phase, you get 2 <FOOD>."],
    cost: {"clay":1},
  },
  impl: cardImpl,
})

export const A053_Claypipe_impl = A053_Claypipe.impl
