import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { createPartialTakeFromSpaceLeaf } from '../helpers/partial-take'

const CARD_ID = 'H074_Spinney'
const FOREST = 'forest'

const cardImpl = {
  listeners: [{
    id: CARD_ID + '-before-forest', cardIds: [CARD_ID], actionSpaces: [FOREST], phases: ['before'], scope: 'opponent',
    handler: ({ space, ownerPlayer }) => {
      if (space?.id !== FOREST || !ownerPlayer || (space.resources.wood ?? 0) < 1) return
      return {
        sourceCard: CARD_ID,
        flow: { ...createPartialTakeFromSpaceLeaf({ sourceCard: CARD_ID, targetSpaceId: FOREST, resource: 'wood' }), targetPlayerId: ownerPlayer.id },
      }
    },
  }],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const H074_Spinney = defineMinorCard({
  meta: {
    id: "H074_Spinney",
    name: "Spinney",
    deck: "H",
    number: 74,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Each time before another player uses the __Forest__ accumulation space, you get 1 <WOOD> from that space."],
    cost: { wood: 1 },
    vp: 1,
    prerequisite: "3 Occupations",
    occupationPrerequisites: { min: 3 },
    implemented: true,
  },
  impl: cardImpl,
})

export const H074_Spinney_impl = H074_Spinney.impl
