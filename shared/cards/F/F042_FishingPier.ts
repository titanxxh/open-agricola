import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { isAccumulationSpace } from '../helpers/action-space-categories'
import { createPartialTakeFromSpaceLeaf } from '../helpers/partial-take'
import { openRoundForSpace } from '../../actions/helpers/placement-availability'

const CARD_ID = 'F042_FishingPier'

const cardImpl = {
  listeners: [{
    id: CARD_ID, cardIds: [CARD_ID], actionSpaces: ['fishing'], phases: ['before'], beforeAdmission: 'triggerOnly',
    handler: ({ state, space }) => {
      const children = state.actionSpaces.flatMap(target => {
        if (target.id === space.id || !isAccumulationSpace(target) || openRoundForSpace(state, target) > state.round) return []
        return (['wood', 'clay', 'reed', 'stone'] as const)
          .filter(resource => (target.resources[resource] ?? 0) > 0)
          .map(resource => createPartialTakeFromSpaceLeaf({
            sourceCard: CARD_ID, targetSpaceId: target.id, resource, includeEffectPreview: true,
          }))
      })
      if (children.length) return { sourceCard: CARD_ID, flow: children.length === 1
        ? { ...children[0]!, optional: true } : { type: 'xor', optional: true, children } }
    },
  }],
} satisfies CardImpl

export const F042_FishingPier = defineMinorCard({
  meta: {
    id: "F042_FishingPier",
    name: "Fishing Pier",
    deck: "F",
    number: 42,
    category: "GOODS_PROVIDER",
    desc: ["Each time you use the __Fishing__ accumulation space, you can also take 1 Building Resource from any other accumulation space."],
    cost: { wood: 2 },
    vp: 1,
    prerequisite: "1 Occupation",
    occupationPrerequisites: { min: 1 },
    implemented: true,
  },
  impl: cardImpl,
})

export const F042_FishingPier_impl = F042_FishingPier.impl
