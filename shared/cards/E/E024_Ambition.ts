import { defineMinorCard } from '../card-source'
import type { CardListenerRegistration, CardListenerContext } from '../card-listeners'
import type { ActionHookPhase, ActionHookResult } from '../../actions/hooks'
import type { CardImpl } from '../registry'
import { readImprovementTypes } from '../../actions/effects/improvement'
import { offerMajorSupplyImprovement } from '../../actions/helpers/improvement-helpers'
import { getAvailableMajorImprovementIds } from '../major/supply'

const CARD_ID = 'E024_Ambition'
const MINOR_IMPROVEMENT_SPACES = new Set([
  'meeting-place',
  'wish-children',
  'urgent-wish-children',
])

const choiceCandidateListener: CardListenerRegistration = {
  id: 'E24-ambition-compute-choice-candidates',
  cardIds: [CARD_ID],
  phases: ['computeChoiceCandidates' as ActionHookPhase],
  actions: ['improvement'],
  handler: (context: CardListenerContext): ActionHookResult | void => {
    if (context.trueAction === false) return
    const targetSpaceId = context.actionContext?.targetSpaceId
    if (
      context.sourceCard &&
      (typeof targetSpaceId !== 'string' || !MINOR_IMPROVEMENT_SPACES.has(targetSpaceId))
    ) return
    const types = readImprovementTypes(context)
    if (types.length !== 1 || types[0] !== 'minor') return
    const extraOptions = getAvailableMajorImprovementIds(context.state)
      .map(id => offerMajorSupplyImprovement(id, 'major'))
    if (extraOptions.length === 0) return
    return { extraOptions }
  },
}

const cardImpl = {
  listeners: [choiceCandidateListener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const E024_Ambition = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: 'Ambition',
    deck: 'E',
    number: 24,
    category: 'ACTIONS_BOOSTER',
    desc: ['Each time you get a __Minor Improvement__ action on an action space, you can build a major improvement instead of playing a minor one.'],
    cost: {},
    prerequisite: '2 Occupations',
    occupationPrerequisites: { min: 2 },
  },
  impl: cardImpl,
})

export const E024_Ambition_impl = E024_Ambition.impl
