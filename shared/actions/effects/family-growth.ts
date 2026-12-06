import type {
  ActionDefinition,
  ActionExecutionResult,
  GameState,
  PlayerState,
} from '../../contract/types'
import type { EventSink } from '../../contract/events'
import { getExtraRoomCapacity } from '../../cards/card-effects'
import { activateSmallestInactive, familySize, hasInactiveWorkerInSupply } from '../../domain/player'
import { addWorkerRef, findActionSpaceById } from '../../domain/space'
import { holdWorkerOnCard } from '../../cards/helpers/card-held-workers'

const effectiveRooms = (player: PlayerState) =>
  player.rooms + getExtraRoomCapacity(player)

const growFamilyCore = (
  state: GameState,
  player: PlayerState,
  fgSpaceId: string,
  eventSink?: EventSink,
  options: { holdNewbornOnCard?: string } = {},
): ActionExecutionResult => {
  const newborn = activateSmallestInactive(player)
  if (!newborn) return { type: 'fail', errorKey: 'log.familyFull' }
  const fgSpace = findActionSpaceById(state, fgSpaceId)
  if (options.holdNewbornOnCard) {
    holdWorkerOnCard(player, options.holdNewbornOnCard, newborn.id)
  } else if (fgSpace) {
    addWorkerRef(fgSpace, player.id, newborn.id)
  }
  eventSink?.emit<'worker.placed'>({
    type: 'worker.placed',
    workerId: newborn.id,
    spaceId: options.holdNewbornOnCard ? `card:${options.holdNewbornOnCard}` : fgSpaceId,
  })
  return { type: 'ok' }
}

export const familyGrowthAction: ActionDefinition = {
  id: 'family-growth',
  nameKey: 'actions.family-growth.name',
  descriptionKey: 'actions.family-growth.description',
  previewEffect: ({ actionContext }) => ({ kind: 'familyGrowth', roomRequired: actionContext?.skipRoomCheck !== true, heldOnCard: typeof actionContext?.holdNewbornOnCard === 'string' ? actionContext.holdNewbornOnCard : undefined }),
  roundAvailable: 1,
  gainPerRound: {},
  canBeExecutedByPlayer: (_state, player, context) => {
    if (!hasInactiveWorkerInSupply(player)) return false
    const skipRoom =
      (context?.actionContext as { skipRoomCheck?: boolean } | undefined)?.skipRoomCheck === true
    return skipRoom || effectiveRooms(player) > familySize(player)
  },
  execute: ({ state, player, space, actionContext, eventSink }) => {
    const skipRoom =
      (actionContext as { skipRoomCheck?: boolean } | undefined)?.skipRoomCheck === true
    if (!skipRoom && effectiveRooms(player) <= familySize(player)) {
      return { type: 'fail', errorKey: 'log.familyGrowthFail' }
    }
    const holdNewbornOnCard =
      typeof actionContext?.holdNewbornOnCard === 'string'
        ? actionContext.holdNewbornOnCard
        : undefined
    return growFamilyCore(state, player, space.id, eventSink, { holdNewbornOnCard })
  },
}
