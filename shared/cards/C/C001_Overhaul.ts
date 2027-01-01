import { defineMinorCard } from '../card-source'
import type { FenceActionPolicy } from '../../actions/effects/fencing'
import type { ActionFlow, PlayerState } from '../../contract/types'
import type { FlowEffectContext } from '../card-effects'
import { getOwnOrdinaryFenceCount, isOwnOrdinaryFenceSegment } from '../../domain/fence-segments'
import { getOwnOrdinaryFenceBuildLimit } from '../../domain/supply-tokens'
import type { CardImpl } from '../registry'

const CARD_ID = 'C001_Overhaul'

const withoutOwnFences = (player: PlayerState): PlayerState => ({
  ...player,
  fenceSegments: player.fenceSegments.filter(segment => !isOwnOrdinaryFenceSegment(segment, player.id)),
})

const rebuildPolicy = (count: number, buildLimit: number) => ({
  allowedSegmentTypes: ['fence'],
  sourcePolicy: 'ownOnly',
  segmentBounds: { fence: { min: count, max: Math.min(count + 3, buildLimit) } },
  costPolicy: { fence: { wood: 0 } },
  cancelPolicy: 'forbidCancel',
  preserveAnimalTotals: true,
} satisfies FenceActionPolicy)

const rebuildContext = (count: number, buildLimit: number) => ({
  trueAction: false,
  fencePolicy: rebuildPolicy(count, buildLimit),
})

const rebuildFlow = (count: number, buildLimit: number, preparedFence?: FlowEffectContext['preparedFence']): ActionFlow => ({
  type: 'seq',
  children: [
    {
      type: 'leaf',
      actionId: 'special-effect',
      sourceCard: CARD_ID,
      params: {
        kind: 'consume-fence',
        count,
        segmentType: 'fence',
        sourcePolicy: 'ownOnly',
      },
    },
    {
      type: 'leaf',
      actionId: 'fence',
      sourceCard: CARD_ID,
      actionContext: { ...rebuildContext(count, buildLimit), preparedFence },
    },
  ],
})

const cardImpl = {
  effect: {
    id: CARD_ID,
    purchaseFence: (player) => {
      const count = getOwnOrdinaryFenceCount(player)
      if (!count) return
      const razed = withoutOwnFences(player)
      return { player: razed, actionContext: rebuildContext(count, getOwnOrdinaryFenceBuildLimit(razed)) }
    },
    onBuy: (_state, player, _payment, ctx) => {
      const fenceCount = getOwnOrdinaryFenceCount(player)
      if (fenceCount === 0) return undefined
      return rebuildFlow(fenceCount, getOwnOrdinaryFenceBuildLimit(player), ctx?.preparedFence)
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const C001_Overhaul = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: 'Overhaul',
    deck: 'C',
    number: 1,
    category: 'FARM_PLANNER',
    desc: ['Immediately raze all of your <FENCE>, add up to 3 <FENCE> from your supply, and rebuild them. (You do not lose any animals during this.)'],
    cost: { wood: 1 },
    prerequisite: '2 Occupations',
    occupationPrerequisites: { min: 2 },
    passing: true,
  },
  impl: cardImpl,
})

export const C001_Overhaul_impl = C001_Overhaul.impl
