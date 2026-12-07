import { defineMinorCard } from '../card-source'
import { getSpaceUsePersonPlacementOrdinal } from '../helpers/round-placement'
import { canUseLinkedSpace, createLinkedSpaceUseLeaf } from '../helpers/linked-space-use'
import type { CardImpl } from '../registry'

const CARD_ID = 'C023_JobContract'
const LESSONS_SPACE_IDS = ['lessons', 'lessons-4'] as const
const cardImpl = {
  listeners: [{
    id: 'C23-job-contract-after-day-laborer',
    cardIds: [CARD_ID],
    phases: ['immediatelyAfter'],
    actionSpaces: ['day-laborer'],
    handler: context => {
      const { state, player, actionContext, actionSpaceUse, space } = context
      const workerId = actionSpaceUse?.personUse?.workerId ?? (actionContext?.viaCardJump ? actionContext.workerId : actionContext?.moveFarmerWorkerId ?? actionContext?.placedWorkerId)
      if (typeof workerId !== 'string' || space.takenBy.length !== 1 || !space.takenBy.some(ref =>
        ref.playerId === player.id && ref.workerId === workerId && !ref.synthetic)) return
      const placementOrdinal = actionSpaceUse?.personUse?.placementOrdinal ?? getSpaceUsePersonPlacementOrdinal(player, { workerId })
      if (!placementOrdinal) return
      const ids = state.players.length === 4 ? ['lessons-4', 'lessons'] : LESSONS_SPACE_IDS
      for (const targetSpaceId of ids) {
        const use = { sourceCard: CARD_ID, targetSpaceId, personUse: { workerId, placementOrdinal } }
        if (canUseLinkedSpace(context, use)) {
          return { flow: { type: 'seq', optional: true, children: [createLinkedSpaceUseLeaf(use)] }, sourceCard: CARD_ID }
        }
      }
    },
  }],
} satisfies CardImpl

export const C023_JobContract = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: 'Job Contract',
    deck: 'C',
    number: 23,
    category: 'ACTIONS_BOOSTER',
    desc: [
        'If both are unoccupied, you can use the __Day Laborer__ and the adjacent __Lessons__ action space with a single person (in that order). Afterward, both spaces are considered occupied.',
      ],
    cost: {},
    prerequisite: 'No Occupations',
    occupationPrerequisites: { max: 0 },
  },
  impl: cardImpl,
})

export const C023_JobContract_impl = C023_JobContract.impl
