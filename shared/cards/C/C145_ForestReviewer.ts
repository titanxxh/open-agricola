import { defineOccupationCard } from '../card-source'
import type { CardListenerRegistration, CardListenerContext } from '../card-listeners'
import type { ActionHookResult } from '../../actions/hooks'
import { GROVE_SPACE_IDS } from '../helpers/action-space-categories'
import { gainLeaf } from '../helpers/pay-gain-node'
import { isSpaceOccupied } from '../../domain/space'
import type { CardImpl } from '../registry'

const CARD_ID = 'C145_ForestReviewer'
const PAIR: readonly (readonly string[])[] = [['forest'], GROVE_SPACE_IDS]

const listener: CardListenerRegistration = {
  id: 'C145-forest-reviewer-any-place-farmer',
  cardIds: [CARD_ID],
  actionSpaces: 'all',
  phases: ['after'],
  scope: 'any',
  handler: (context: CardListenerContext): ActionHookResult | void => {
    const { state, space } = context
    if (!space || !PAIR.flat().includes(space.id)) return
    const other = PAIR.find((ids) => !ids.includes(space.id))!
    if (!state.actionSpaces.some((candidate) => other.includes(candidate.id) && isSpaceOccupied(candidate))) return
    return { flow: gainLeaf(CARD_ID, { reed: 1 }), sourceCard: CARD_ID }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const C145_ForestReviewer = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: 'Forest Reviewer',
    deck: 'C',
    number: 145,
    category: 'BUILDING_RESOURCE_PROVIDER',
    desc: [
        'Each time after any player (including you) uses the unoccupied __Grove__ or __Forest__ accumulation space while the other of the two is occupied, you get 1 <REED>.',
      ],
    cost: {},
    players: '3+',
  },
  impl: cardImpl,
})

export const C145_ForestReviewer_impl = C145_ForestReviewer.impl
