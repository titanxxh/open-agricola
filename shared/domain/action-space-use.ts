import type { ActionExecutionContext, ActionSpaceUseContext, GameState } from '../contract/types'
import type { EventSink } from '../contract/events'
import { appendImmediateEvents } from '../events/append'

export const isWorkPhaseOpen = (state: GameState): boolean =>
  state.roundPhase === 'work' || state.roundPhase === 'returning-home'
    && !state.events.some(event => event.round === state.round && event.type === 'work.ended')

export function recordActionSpaceUse(
  context: Pick<ActionExecutionContext, 'state' | 'player' | 'space' | 'sourceCard' | 'completedTransactionEvents'> & { eventSink?: EventSink },
  use: ActionSpaceUseContext,
): ActionSpaceUseContext {
  const { state, player, space, eventSink, sourceCard, completedTransactionEvents = [] } = context
  const recorded = new Set([...state.events, ...completedTransactionEvents].flatMap(event => event.type === 'actionSpace.useStarted' ? [event.useId] : []))
  const useId = `use:${recorded.size + 1}`
  const event = {
    type: 'actionSpace.useStarted' as const,
    useId,
    spaceId: space.id,
    newPlacement: use.newPlacement,
    ...(use.personUse ? { personUse: use.personUse } : {}),
    accumulation: { ...space.gainPerRound },
    workPhase: isWorkPhaseOpen(state),
    actorPlayerId: player.id,
    sourceActionId: space.id,
    sourceCardId: sourceCard,
  }
  if (eventSink) eventSink.emit(event)
  else appendImmediateEvents(state, [event])
  return { ...use, useId }
}
