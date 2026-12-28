import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import { futureMeeplesNode } from '../../actions/effects/internal/future-meeples'

const CARD_ID = 'G114_Synergizer'

const cardImpl = {
  listeners: [{
    id: CARD_ID, cardIds: [CARD_ID], actionSpaces: ['farmland'], phases: ['before'], mandatory: true, beforeAdmission: 'triggerOnly',
    handler: ({ state, player }) => {
      const children = ([1, 3] as const).filter(offset => state.round + offset <= 14).map(offset => futureMeeplesNode({
        cardId: CARD_ID, playerId: player.id,
        entries: [{ round: state.round + offset, resources: offset === 1 ? { grain: 1 } : { vegetable: 1 } }],
      }))
      if (!children.length) return
      return { sourceCard: CARD_ID, flow: children.length === 1 ? children[0]! : { type: 'xor', children } }
    },
  }],
} satisfies CardImpl

export const G114_Synergizer = defineOccupationCard({
  meta: {
    id: "G114_Synergizer",
    name: "Synergizer",
    deck: "G",
    number: 114,
    category: "CROP_PROVIDER",
    desc: ["Each time you use the __Farmland__ action space, add 1 or 3 to the current Round and place 1 <GRAIN> or <VEGETABLE> on the corresponding Round space, respectively. At the start of that Round, you get the Crop."],
    cost: {},
    players: "1+",
    implemented: true,
    placesFutureRoundGoods: true,
  },
  impl: cardImpl,
})

export const G114_Synergizer_impl = G114_Synergizer.impl
