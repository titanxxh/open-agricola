import { defineOccupationCard } from '../card-source'
import type { CardListenerRegistration, CardListenerContext } from '../card-listeners'
import type { ActionHookPhase, ActionHookResult } from '../../actions/hooks'
import type { ActionChoiceOption, ActionSpace, GameState, GuestWorkerSource, SupplyWorkerSource } from '../../contract/types'
import { OCCUPIED_SPACE_CHOICE_PREFIX } from '../../actions/helpers/placement-constants'
import { canSow, isUnconditionalSow } from '../../actions/effects/sow'
import { findDispatchableGuest, guestMayEnter } from '../../domain/guests'
import { isSpaceOccupied } from '../../domain/space'
import { peopleLeftToPlace } from '../../actions/guest-turns'
import type { CardImpl } from '../registry'
import { readTurnScopeToken } from '../helpers/turn-token'

const CARD_ID = 'A094_LazySowman'
const isMeetingPlace = (space: ActionSpace) => space.id === 'meeting-place'
const isOwnersActiveWorkTurn = (context: CardListenerContext) =>
  context.state.roundPhase === 'work' && readTurnScopeToken(context.player) !== undefined
const isOwnersWorkTurnPreview = (context: CardListenerContext) =>
  isOwnersActiveWorkTurn(context) || (
    context.state.roundPhase === 'work' &&
    context.turnScopeProjection?.playerId === context.player.id
  )

const canPlaceAnotherPerson = (context: CardListenerContext) => {
  const { state, player, actionHooks, actionContext, turnScopeProjection } = context
  const pendingPlacement = turnScopeProjection?.playerId === player.id ||
    (actionContext?.trueAction === true && actionContext.targetSpaceId === undefined)
  const source = actionContext?.workerSource as GuestWorkerSource | SupplyWorkerSource | undefined
  if (pendingPlacement && source?.kind === 'guest') {
    const guest = findDispatchableGuest(state, player, source.guestId)
    if (!guest || !guestMayEnter(guest.where, context.space)) return false
    const remaining = { ...player, guests: player.guests?.filter(entry => entry.id !== guest.id) }
    const projected = { ...state, players: state.players.map(p => p.id === player.id ? remaining : p) }
    return peopleLeftToPlace(projected, remaining, actionHooks) > 0
  }
  const reserved = pendingPlacement && source?.kind !== 'supply' ? 1 : 0
  return peopleLeftToPlace(state, player, actionHooks) > reserved
}

const getOpenRound = (state: GameState, space: ActionSpace) => {
  const roundIndex = state.roundActionOrder.findIndex((spaceId) => spaceId === space.id)
  return roundIndex === -1 ? space.roundAvailable : roundIndex + 1
}

const isOpenSpace = (state: GameState, space: ActionSpace) => {
  return state.round >= getOpenRound(state, space)
}

const computeReplaceListener: CardListenerRegistration = {
  id: 'A94-lazy-sowman-replace-sow',
  cardIds: [CARD_ID],
  phases: ['computeReplace' as ActionHookPhase],
  actions: ['sow'],
  handler: (context: CardListenerContext): ActionHookResult | void => {
    if (!isOwnersActiveWorkTurn(context)) return
    if (context.actionContext?.checkedReplaceAction === true) return
    if (!isUnconditionalSow(context.actionContext, context.player)) return
    if (!canPlaceAnotherPerson(context)) return
    const constraints = context.state.actionSpaces
      .filter((space) => !isMeetingPlace(space))
      .map((space) => space.id)
    return {
      decline: true,
      alternativeFlow: {
        type: 'seq',
        optional: true,
        promptKey: 'ui.interactionLazySowmanPlace',
        choiceLabelKey: 'ui.interactionUseCard',
        choiceLabelParams: {
          cardNameKey: 'cards.A094_LazySowman.name',
        },
        children: [
          {
            type: 'leaf',
            actionId: 'place-farmer',
            sourceCard: CARD_ID,
            actionContext: { constraints },
          },
        ],
      },
      sourceCard: CARD_ID,
    }
  },
}

const isDoableListener: CardListenerRegistration = {
  id: 'A94-lazy-sowman-isdoable-sow',
  cardIds: [CARD_ID],
  phases: ['isDoable' as ActionHookPhase],
  actions: ['sow'],
  handler: (context: CardListenerContext): ActionHookResult | void => {
    if (!isOwnersWorkTurnPreview(context)) return
    if (context.actionContext?.checkedReplaceAction === true) return
    if (!isUnconditionalSow(context.actionContext, context.player)) return
    if (canSow(context.player)) return
    if (!canPlaceAnotherPerson(context)) return
    return { doable: true }
  },
}

const computeArgsListener: CardListenerRegistration = {
  id: 'A94-lazy-sowman-compute-args-place-farmer',
  cardIds: [CARD_ID],
  phases: ['computeArgs' as ActionHookPhase],
  actions: ['place-farmer'],
  handler: (context: CardListenerContext): ActionHookResult | void => {
    if (context.result?.type !== 'request' || context.result.request.kind !== 'choice') return
    if (context.sourceCard !== CARD_ID) return
    const extraOptions: ActionChoiceOption[] = context.state.actionSpaces
      .filter((space) =>
        isOpenSpace(context.state, space) &&
        !isMeetingPlace(space) &&
        isSpaceOccupied(space) &&
        space.canBeExecutedByPlayer(context.state, context.player, { actionHooks: context.actionHooks }),
      )
      .map((space) => ({
        value: `${OCCUPIED_SPACE_CHOICE_PREFIX}${space.id}`,
        labelKey: space.nameKey,
        sourceCard: CARD_ID,
      }))
    if (extraOptions.length === 0) return
    return { extraOptions, sourceCard: CARD_ID }
  },
}

const cardImpl = {
  listeners: [computeReplaceListener, isDoableListener, computeArgsListener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const A094_LazySowman = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Lazy Sowman",
    deck: "A",
    number: 94,
    category: "ACTIONS_BOOSTER",
    desc: ["Each time you decline an unconditional __Sow__ action on your turn, you can immediately place another person on an action space of your choice (even if it is occupied)."],
    rules: ["The additional person cannot be placed on __Meeting Place__."],
    cost: {},
    players: "1+",
  },
  impl: cardImpl,
})

export const A094_LazySowman_impl = A094_LazySowman.impl
