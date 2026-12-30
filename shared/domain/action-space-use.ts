import type { ActionExecutionContext, ActionSpaceUseContext, GameState, PlayerState } from '../contract/types'
import type { ActionSpaceUseStartedEvent, DraftGameEvent, EventSink, GameEvent } from '../contract/events'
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
    ...(use.ciderWith ? { ciderWith: use.ciderWith, ciderDraws: use.ciderDraws } : {}),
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

type RecordedEvent = GameEvent | DraftGameEvent

export type SpaceUseHistory = {
  state: Partial<Pick<GameState, 'events'>>
  player?: Pick<PlayerState, 'id'>
  transactionEvents?: readonly RecordedEvent[]
  completedTransactionEvents?: readonly RecordedEvent[]
}

export const readCurrentSpaceUse = (
  { state, player, transactionEvents, completedTransactionEvents }: SpaceUseHistory,
  spaceId: string,
): { use: ActionSpaceUseStartedEvent; since: GameEvent[] } | undefined => {
  const since: GameEvent[] = []
  for (const events of [transactionEvents ?? completedTransactionEvents ?? [], state.events ?? []]) {
    for (let index = events.length - 1; index >= 0; index -= 1) {
      const event = events[index] as GameEvent
      if (event.type === 'actionSpace.useStarted') {
        return event.spaceId === spaceId && event.actorPlayerId === player?.id ? { use: event, since } : undefined
      }
      since.push(event)
    }
  }
  return undefined
}
