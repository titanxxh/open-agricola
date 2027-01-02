import type {
  ActionFlow, GameState, GuestPlacementScope, GuestRecord, GuestWorkerSource, PlayerState,
} from '../../contract/types'
import { findDispatchableGuest } from '../../domain/guests'
import { workersAvailable } from '../../domain/player'

export type GuestGrantOptions = {
  round?: number
  where?: GuestPlacementScope
}

export const canUseGuestThisRound = (state: GameState): boolean =>
  state.roundPhase === 'work' || (state.roundPhase === 'preparation' && state.workEndWindowRound !== state.round)

export const grantGuestLeaf = (cardId: string, options: GuestGrantOptions = {}): ActionFlow => ({
  type: 'leaf',
  actionId: 'guest',
  sourceCard: cardId,
  params: { operation: 'grant', ...options },
})

export const grantImmediateGuestLeaf = (
  cardId: string,
  options: { where?: GuestPlacementScope; optional?: boolean } = {},
): ActionFlow => ({
  type: 'leaf',
  actionId: 'guest',
  sourceCard: cardId,
  params: { operation: 'grant-immediate', ...options },
})

const guestChoiceLabel = (guest: GuestRecord) => ({
  choiceLabelKey: 'actions.activate-extra-turn.name',
  choiceLabelParams: { guestId: guest.id, guestCardId: guest.sourceCardId },
})

export const guestTurnActivation = (guest: GuestRecord): ActionFlow => ({
  type: 'leaf',
  actionId: 'activate-extra-turn',
  params: { guestId: guest.id },
  ...guestChoiceLabel(guest),
})

export const guestTurnFlow = (state: GameState, player: PlayerState, guestId: unknown): ActionFlow | undefined => {
  const guest = findDispatchableGuest(state, player, guestId)
  if (!guest) return
  const source: GuestWorkerSource = { kind: 'guest', guestId: guest.id }
  const dispatch: ActionFlow = {
    type: 'leaf',
    actionId: 'place-farmer',
    ...guestChoiceLabel(guest),
    actionContext: { workerSource: source },
  }
  if (workersAvailable(state, player) > 0) return dispatch
  return {
    type: 'xor',
    children: [
      dispatch,
      {
        type: 'leaf',
        actionId: 'guest',
        choiceLabelKey: 'ui.interactionDecline',
        params: { operation: 'void', guestId: guest.id },
      },
    ],
  }
}
