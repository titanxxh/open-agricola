import type { ActionFlow } from '../../contract/types'
import { getPlayerActionSpaceConfig } from '../player-action-space'
import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { openRoundForSpace } from '../../actions/helpers/placement-availability'
import { familyGrowthAction } from '../../actions/effects/family-growth'
import { isSpaceOccupied } from '../../domain/space'

const CARD_ID = 'H021_LoveGarden'

const spaces = new Set(['wish-children', 'urgent-wish-children', 'modest-wish-children-56',
  'farm-expansion', 'house-building-56'])
const includesTarget = (flow: ActionFlow | undefined): boolean => {
  if (!flow) return false
  if (flow.type === 'leaf') return flow.actionId === 'construct' || flow.actionId === 'family-growth'
  return flow.children.some(includesTarget)
}
const cardImpl = {
  prerequisiteCheck: (_p, s) => !!s?.actionSpaces.some(a => a.id === 'wish-children' && openRoundForSpace(s, a) <= s.round),
  effect: {
    id: CARD_ID,
    onAllWorkersPlaced: (s, p) => {
      if (!familyGrowthAction.canBeExecutedByPlayer(s, p)) return
      const open = s.actionSpaces.filter(space => {
        if (openRoundForSpace(s, space) > s.round) return false
        if (spaces.has(space.id)) return true
        if (!getPlayerActionSpaceConfig(space.id)) return false
        return includesTarget(space.flowFactory?.({ state: s, player: p, space, actionHooks: undefined, previewMode: 'base' }) ?? space.flow)
      })
      if (open.some(a => a.id === 'wish-children') && open.every(a => isSpaceOccupied(a))) return {
        type: 'leaf', actionId: 'family-growth', sourceCard: CARD_ID, optional: true, actionContext: { trueAction: true },
      }
    },
  },
} satisfies CardImpl

export const H021_LoveGarden = defineMinorCard({
  meta: {
    id: "H021_LoveGarden",
    name: "Love Garden",
    deck: "H",
    number: 21,
    category: "ACTIONS_BOOSTER",
    desc: ["At the end of each Work Phase, if all action spaces with a __Build Rooms__ and __Family Growth__ action are occupied, you can take a __Family Growth with Room Only__ action."],
    cost: { food: 2 },
    prerequisite: "Basic Wish for Children in play",
    implemented: true,
  },
  impl: cardImpl,
})

export const H021_LoveGarden_impl = H021_LoveGarden.impl
