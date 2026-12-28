import { defineMinorCard } from '../card-source'
import type { CardListenerRegistration, CardListenerContext } from '../card-listeners'
import type { ActionHookPhase, ActionHookResult } from '../../actions/hooks'
import { readImprovementTypes } from '../../actions/effects/improvement'
import { getExtraRoomCapacity } from '../card-effects'
import { familySize } from '../../domain/player'
import { canStartGrantedAction } from '../helpers/granted-action'
import type { CardImpl } from '../registry'

const CARD_ID = 'D021_Recruitment'

const effectiveRooms = (player: CardListenerContext['player']) =>
  player.rooms + getExtraRoomCapacity(player)

const hasHouseRoom = (player: CardListenerContext['player']) =>
  effectiveRooms(player) > familySize(player)

const shouldOfferReplace = (context: CardListenerContext) => {
  if (context.actionContext?.checkedReplaceAction) return false
  if (context.state.round < 5) return false
  if (!hasHouseRoom(context.player)) return false
  if (context.actionContext?.trueAction === false) return false
  return true
}

const computeReplaceListener: CardListenerRegistration = {
  id: 'D21-recruitment-replace-improvement',
  cardIds: [CARD_ID],
  phases: ['computeReplace' as ActionHookPhase],
  actions: ['improvement'],
  handler: (context: CardListenerContext): ActionHookResult | void => {
    const types = readImprovementTypes(context)
    if (!types.includes('minor')) return
    if (!shouldOfferReplace(context)) return
    return {
      decline: true,
      alternativeFlow: {
        type: 'seq',
        children: [
          {
            type: 'leaf',
            actionId: 'family-growth',
            sourceCard: CARD_ID,
          },
        ],
      },
      sourceCard: CARD_ID,
    }
  },
}

const isDoableListener: CardListenerRegistration = {
  id: 'D21-recruitment-isdoable-improvement',
  cardIds: [CARD_ID],
  phases: ['isDoable' as ActionHookPhase],
  actions: ['improvement'],
  handler: (context: CardListenerContext): ActionHookResult | void => {
    const types = readImprovementTypes(context)
    if (!types.includes('minor')) return
    if (!shouldOfferReplace(context)) return
    if (!canStartGrantedAction({ cardId: CARD_ID, actionId: 'family-growth' }, context.state, context.player, context.actionHooks)) return
    return { doable: true }
  },
}

const cardImpl = {
  prerequisiteCheck: (player, state) => {
    if (!state) return true
    const active = (player.workers ?? []).filter((w) => w.isActive)
    if (active.length === 0) return true
    const placedIds = new Set<string>()
    for (const space of state.actionSpaces) {
      for (const ref of space.takenBy) {
        if (ref.playerId === player.id) placedIds.add(ref.workerId)
      }
    }
    return active.every((w) => placedIds.has(w.id))
  },
  listeners: [computeReplaceListener, isDoableListener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const D021_Recruitment = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: 'Recruitment',
    deck: 'D',
    number: 21,
    category: 'ACTIONS_BOOSTER',
    desc: ['From round 5 on, provided you have room in your house, each time you get a __Minor Improvement__ action, you can take a __Family Growth__ action instead.'],
    cost: { food: 1 },
    prerequisite: 'No People Left in the House',
  },
  impl: cardImpl,
})

export const D021_Recruitment_impl = D021_Recruitment.impl
