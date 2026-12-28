import { defineOccupationCard } from '../card-source'
import type { ActionFlow, GameState, PlayerState } from '../../contract/types'
import { futureMeeplesNode } from '../../actions/effects/internal/future-meeples'
import type { CardListenerRegistration } from '../card-listeners'
import { readCardExtraData } from '../helpers/card-state'
import type { CardImpl } from '../registry'

const CARD_ID = 'F142_SiloGirl'

const schedule = (state: GameState, player: PlayerState): ActionFlow | undefined => {
  const count = 14 - state.round
  if (count <= 0 || player.houseType !== 'stone' || readCardExtraData(player, CARD_ID, 'scheduled')) return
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
          entries: Array.from({ length: count }, (_, index) => state.round + index + 1)
            .map(round => ({ round, resources: round % 2 === 0 ? { grain: 1 } : { vegetable: 1 } })),
        }),
        sourceCard: CARD_ID,
      },
    ],
  }
}

const listener: CardListenerRegistration = {
  id: 'F142-silo-girl-after-renovation',
  cardIds: [CARD_ID],
  phases: ['after'],
  actions: ['renovate-house'],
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

export const F142_SiloGirl = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Silo Girl",
    deck: "F",
    number: 142,
    category: "CROP_PROVIDER",
    desc: ["Once you live in a Stone House, place 1 Crop on each remaining Round space: <GRAIN> if the Round is even, <VEGETABLE> if odd. At the start of these Rounds, you get the Crop."],
    cost: {},
    players: "3+",
    placesFutureRoundGoods: true,
  },
  impl: cardImpl,
})

export const F142_SiloGirl_impl = F142_SiloGirl.impl
