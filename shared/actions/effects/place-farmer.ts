import type { PersonUseReceipt } from '../../contract/person-use'
import type {
  ActionChoiceOption,
  ActionDefinition,
  ActionExecutionResult,
  ActionFlow,
  ActionSpace,
  GameState,
  PlayerState,
} from '../../contract/types'
import { resetComputeReplaceGuards } from '../../engine/replace-guard'
import { recordRoundPlacement } from '../../cards/helpers/round-placement'
import { writeActionSnapshotExtraData } from '../../cards/helpers/action-snapshot'
import {
  addLinkedSpaceBlocks,
  addWorkerRef,
  findActionSpaceById,
  findActionSpaceByWorker,
  isSpaceBlocked,
  removeWorkerRef,
} from '../../domain/space'
import { smallestAvailableWorker } from '../../domain/player'
import { dispatchableGuests } from '../../domain/guests'
import { selectWorkerForMoorAction } from '../../moor/heating'
import { incPlacedFarmers } from '../../session/stats'
import type { ActionHookRegistry } from '../hooks'
import { canEnterSpace, computeAllowedPlacementSpaces, computePersonPlacements, personSpaceUseContext, type AllowedPlacement } from '../helpers/placement-availability'
import { refreshChoiceOptions } from '../helpers/refresh-choice-options'
import { missingBuildingResourceSpaceIds } from '../helpers/missing-building-resource-spaces'
import { CIDER_CHOICE_PREFIX, OCCUPIED_SPACE_CHOICE_PREFIX } from '../helpers/placement-constants'
import { declaresPlacementPerson, resolvePlacementPerson, type PlacementPerson } from '../helpers/placement-person'
import { collectBeforeActionSpaceUseFlows } from '../../cards/card-listeners'
import { recordActionSpaceUse } from '../../domain/action-space-use'
import { drinkFlows, personToDrinkWith, playersDrawingAt } from '../../irrigation/cider-placement'

const canUseSpaceWithoutPerson = (state: GameState, player: PlayerState, space: ActionSpace | undefined): space is ActionSpace =>
  space !== undefined && canEnterSpace(space, player, state) && !isSpaceBlocked(space)

const workerlessTarget = (state: GameState, targetSpaceId: unknown): ActionSpace | undefined =>
  typeof targetSpaceId === 'string' ? findActionSpaceById(state, targetSpaceId) : undefined

export { OCCUPIED_SPACE_CHOICE_PREFIX } from '../helpers/placement-constants'

const FAMILY_PERSON_KEY = 'familyPerson'

const usesLiveBuildingResourceConstraints = (
  actionContext: Record<string, unknown> | undefined,
): boolean => actionContext?.constraintsMode === 'missing-building-resource'

const constrainPlacements = <T extends { spaceId: string }>(
  allowed: T[],
  state: GameState,
  player: PlayerState,
  actionContext: Record<string, unknown> | undefined,
): T[] => {
  if (usesLiveBuildingResourceConstraints(actionContext)) {
    const allowSet = new Set(missingBuildingResourceSpaceIds(state, player))
    return allowed.filter((placement) => allowSet.has(placement.spaceId))
  }
  const constraints = actionContext?.constraints
  if (!Array.isArray(constraints) || constraints.length === 0) return allowed
  const allowSet = new Set(constraints.filter((id): id is string => typeof id === 'string'))
  return allowed.filter((placement) => allowSet.has(placement.spaceId))
}

const legalPlacements = (
  state: GameState,
  player: PlayerState,
  actionHooks: ActionHookRegistry | undefined,
  sourceCard: string | undefined,
  actionContext: Record<string, unknown> | undefined,
  person = resolvePlacementPerson({ state, player, actionContext, sourceCard }),
) => {
  const allowed = constrainPlacements(computePersonPlacements(state, player, {
    actionHooks,
    sourceCard,
    actionContext,
    ignoreWorkerAvailability: person !== undefined,
  }), state, player, actionContext)
  const allowsSpace = person?.allowsSpace
  if (!allowsSpace) return allowed
  return allowed.filter((placement) => {
    const space = findActionSpaceById(state, placement.spaceId)
    return space !== undefined && allowsSpace(space)
  })
}

export function hasLegalPlaceFarmerTargets(
  state: GameState,
  player: PlayerState,
  actionHooks: ActionHookRegistry | undefined,
  sourceCard: string | undefined,
  actionContext: Record<string, unknown> | undefined,
): boolean {
  return legalPlacements(state, player, actionHooks, sourceCard, actionContext).length > 0
}

const placementChoiceValue = ({ spaceId, allowOccupied, withCider }: AllowedPlacement): string =>
  `${withCider ? CIDER_CHOICE_PREFIX : allowOccupied ? OCCUPIED_SPACE_CHOICE_PREFIX : ''}${spaceId}`

const placementOptions = (
  state: GameState,
  allowed: AllowedPlacement[],
): ActionChoiceOption[] => allowed.map((placement) => {
  const space = findActionSpaceById(state, placement.spaceId)!
  return {
    value: placementChoiceValue(placement),
    labelKey: placement.option?.labelKey ?? space.nameKey,
    labelParams: placement.option?.labelParams,
    sourceCard: placement.option?.sourceCard,
    effectPreview: placement.option?.effectPreview,
    descriptionPreview: placement.option?.descriptionPreview,
    disabled: placement.option?.disabled,
    disabledReasonKey: placement.option?.disabledReasonKey,
  }
})

const placeFarmer = (
  state: GameState,
  player: PlayerState,
  space: ActionSpace,
): ActionExecutionResult & { workerId?: string; personUse?: PersonUseReceipt } => {
  const worker = selectWorkerForMoorAction(state, player, space.id)
  if (!worker) {
    return { type: 'fail', errorKey: 'log.placeFarmerFail' }
  }
  addWorkerRef(space, player.id, worker.id)
  addLinkedSpaceBlocks(state, space, player.id, worker.id)
  const personUse = recordRoundPlacement(player, space.id, worker.id)
  return { type: 'ok', workerId: worker.id, personUse }
}

const placePerson = (
  state: GameState,
  player: PlayerState,
  space: ActionSpace,
  person: PlacementPerson,
): ActionExecutionResult & { workerId?: string; personUse?: PersonUseReceipt } => {
  const workerId = person.enter(space)
  if (!workerId) return { type: 'fail', errorKey: 'log.placeFarmerFail' }
  addWorkerRef(space, player.id, workerId)
  addLinkedSpaceBlocks(state, space, player.id, workerId)
  const personUse = recordRoundPlacement(player, space.id, workerId)
  return { type: 'ok', workerId, personUse }
}

const cardPlacementGuests = (
  state: GameState,
  player: PlayerState,
  actionHooks: ActionHookRegistry | undefined,
  sourceCard: string | undefined,
  actionContext: Record<string, unknown> | undefined,
) => sourceCard === undefined || declaresPlacementPerson(actionContext) || actionContext?.[FAMILY_PERSON_KEY] === true
  ? []
  : dispatchableGuests(state, player).filter(guest => legalPlacements(state, player, actionHooks, sourceCard,
    { ...actionContext, workerSource: { kind: 'guest', guestId: guest.id } }).length > 0)

const choosePlacementPerson = (
  state: GameState,
  player: PlayerState,
  actionHooks: ActionHookRegistry | undefined,
  sourceCard: string | undefined,
  actionContext: Record<string, unknown> | undefined,
): ActionFlow | undefined => {
  const guests = cardPlacementGuests(state, player, actionHooks, sourceCard, actionContext)
  if (guests.length === 0) return
  const familyContext = { ...actionContext, [FAMILY_PERSON_KEY]: true }
  const family = smallestAvailableWorker(state, player) !== null
    && legalPlacements(state, player, actionHooks, sourceCard, familyContext).length > 0
  const choices: ActionFlow[] = [
    ...(family ? [{
      type: 'leaf' as const, actionId: 'place-farmer', sourceCard, actionContext: familyContext,
      choiceLabelKey: 'actions.place-farmer.name',
    }] : []),
    ...guests.map((guest): ActionFlow => ({
      type: 'leaf', actionId: 'place-farmer', sourceCard,
      actionContext: { ...actionContext, workerSource: { kind: 'guest', guestId: guest.id } },
      choiceLabelKey: 'actions.activate-extra-turn.name',
      choiceLabelParams: { guestId: guest.id, guestCardId: guest.sourceCardId },
    })),
  ]
  return choices.length === 1 ? choices[0] : { type: 'xor', children: choices }
}

const placementPersonAvailable = (
  state: GameState,
  player: PlayerState,
  actionHooks: ActionHookRegistry | undefined,
  sourceCard: string | undefined,
  actionContext: Record<string, unknown> | undefined,
): boolean => {
  const person = resolvePlacementPerson({ state, player, actionContext, sourceCard })
  if (!person) return false
  return !person.needsTarget || legalPlacements(state, player, actionHooks, sourceCard, actionContext, person).length > 0
}

export const placeFarmerAction: ActionDefinition = {
  id: 'place-farmer',
  nameKey: 'actions.place-farmer.name',
  descriptionKey: 'actions.place-farmer.description',
  roundAvailable: 1,
  gainPerRound: {},
  projectInteractionRequest: ({ state, player, actionContext, actionHooks, sourceCard, afterAnytime }, request) => {
    const live = usesLiveBuildingResourceConstraints(actionContext)
    if ((!live && !afterAnytime) || request.kind !== 'choice' || !actionHooks) return { request }
    const options = placementOptions(state, legalPlacements(state, player, actionHooks, sourceCard, actionContext))
    if (!live) return { request: { ...request, options: refreshChoiceOptions(request.options, options) } }
    const unchanged = options.length === request.options.length && options.every((option, index) => {
      const current = request.options[index]
      return option.value === current?.value
        && option.labelKey === current?.labelKey
        && option.disabled === current?.disabled
        && option.disabledReasonKey === current?.disabledReasonKey
        && option.sourceCard === current?.sourceCard
    })
    return { request: unchanged ? request : { ...request, options } }
  },
  canBeExecutedByPlayer: (state, player, context) =>
    context?.actionContext?.viaCardJump === true
      ? context.actionContext.workerId === undefined
        ? canUseSpaceWithoutPerson(state, player, workerlessTarget(state, context.actionContext.targetSpaceId))
        : typeof context.actionContext.workerId === 'string'
          && findActionSpaceByWorker(state, player.id, context.actionContext.workerId) !== undefined
      : declaresPlacementPerson(context?.actionContext)
      ? placementPersonAvailable(state, player, context?.actionHooks, context?.sourceCard, context?.actionContext)
      : smallestAvailableWorker(state, player) !== null
        || cardPlacementGuests(state, player, context?.actionHooks, context?.sourceCard, context?.actionContext).length > 0,
  previewEffect: ({ state, actionContext }) => {
    const constraints = actionContext?.constraints
    const fixedTarget = Array.isArray(constraints) && constraints.length === 1 && typeof constraints[0] === 'string'
      ? constraints[0] : undefined
    const target = state.actionSpaces.find((space) => space.id === (actionContext?.targetSpaceId ?? fixedTarget))
    return target ? { kind: 'actionSpace', spaceId: target.id, nameKey: target.nameKey } : undefined
  },
  execute: ({ actionHooks, state, player, sourceCard, actionContext, eventSink, completedTransactionEvents }) => {
    if (actionContext?.viaCardJump) {
      const sourceCard = actionContext.sourceCard as string | undefined
      const workerId = actionContext.workerId as string | undefined
      const targetSpaceId = actionContext.targetSpaceId as string | undefined
      if (!sourceCard || !targetSpaceId) {
        return { type: 'fail', errorKey: 'log.placeFarmerFail' }
      }

      const isWorkerless = !workerId

      let fromSpace: ActionSpace | undefined
      if (!isWorkerless) {
        fromSpace = findActionSpaceByWorker(state, player.id, workerId)
        if (!fromSpace) {
          return { type: 'fail', errorKey: 'log.placeFarmerFail' }
        }
      }
      const targetSpace = findActionSpaceById(state, targetSpaceId)
      if (!targetSpace || (isWorkerless && !canUseSpaceWithoutPerson(state, player, targetSpace))) {
        return { type: 'fail', errorKey: 'log.placeFarmerFail' }
      }

      if (!isWorkerless) {
        const allowed = computeAllowedPlacementSpaces(state, player, { actionHooks, actionSpaceUse: { newPlacement: false }, sourceCard, actionContext, ignoreWorkerAvailability: true })
        if (!allowed.some(a => a.spaceId === targetSpaceId)) {
          return { type: 'fail', errorKey: 'log.placeFarmerFail' }
        }
      }

      actionContext.jumpChain = [
        ...((actionContext.jumpChain as string[] | undefined) ?? []),
        sourceCard,
      ]

      if (!isWorkerless && fromSpace) {
        removeWorkerRef(state, fromSpace, player.id, workerId!)

        addWorkerRef(targetSpace, player.id, workerId!)
        addLinkedSpaceBlocks(state, targetSpace, player.id, workerId!)
        recordRoundPlacement(player, targetSpace.id, workerId!, true)
        incPlacedFarmers(player)
        eventSink?.emit<'worker.placed'>({
          type: 'worker.placed',
          workerId: workerId!,
          spaceId: targetSpaceId,
          viaCardId: sourceCard,
        })
      }

      const use = recordActionSpaceUse({ state, player, space: targetSpace, eventSink, sourceCard, completedTransactionEvents }, { newPlacement: false })
      const jumpActionContext = personSpaceUseContext(resetComputeReplaceGuards(actionContext))
      const targetLeaf: ActionFlow = {
        type: 'leaf',
        actionId: targetSpaceId,
        spaceUse: use,
        expandFlow: true,
        sourceCard,
        actionContext: jumpActionContext,
      }
      const beforeFlows = collectBeforeActionSpaceUseFlows(actionHooks, state, player, targetSpace, use, jumpActionContext)
      if (beforeFlows.length > 0) {
        return {
          type: 'flow',
          flow: {
            type: 'seq',
            children: [...beforeFlows, targetLeaf],
          },
        }
      }
      return { type: 'flow', flow: targetLeaf }
    }

    const personChoice = choosePlacementPerson(state, player, actionHooks, sourceCard, actionContext)
    if (personChoice) return { type: 'flow', flow: personChoice }
    const person = resolvePlacementPerson({ state, player, actionContext, sourceCard })
    if (declaresPlacementPerson(actionContext)) {
      if (!person) return { type: 'fail', errorKey: 'log.placeFarmerFail' }
      person.claim?.()
    }
    const allowed = legalPlacements(state, player, actionHooks, sourceCard, actionContext, person)
    if (allowed.length === 0) return { type: 'fail', errorKey: 'log.placeFarmerFail' }
    const options = placementOptions(state, allowed)
    return {
      type: 'request',
      request: { kind: 'choice', options, ...(allowed.some(({ withCider }) => withCider) ? { requiresExplicitChoice: true } : {}) },
      promptKey: actionContext?.occupiedEntry === true ? 'ui.interactionOccupiedSpaceEntry' : 'ui.interactionPlaceFarmerExtra',
    }
  },
  resolveChoice: ({ actionHooks, state, player, sourceCard, actionContext, eventSink, completedTransactionEvents }, choice) => {
    const person = resolvePlacementPerson({ state, player, actionContext, sourceCard })
    if (declaresPlacementPerson(actionContext) && !person) {
      return { type: 'fail', errorKey: 'log.placeFarmerFail' }
    }
    const placement = legalPlacements(state, player, actionHooks, sourceCard, actionContext, person)
      .find((entry) => placementChoiceValue(entry) === choice)
    const targetSpace = findActionSpaceById(state, placement?.spaceId)
    if (!placement || !targetSpace) return { type: 'fail', errorKey: 'log.placeFarmerFail' }
    const targetSpaceId = targetSpace.id
    const ciderWith = placement.withCider ? personToDrinkWith(targetSpace) : undefined
    const drawingPlayerIds = ciderWith ? playersDrawingAt(state, player, ciderWith) : []

    const placeResult = person
      ? placePerson(state, player, targetSpace, person)
      : placeFarmer(state, player, targetSpace)
    if (placeResult.type === 'fail') return placeResult
    incPlacedFarmers(player)
    writeActionSnapshotExtraData(player, 'placedWorkerId', placeResult.workerId)
    const personActionContext = person?.placed?.()
    const useSourceCard = person?.ownsUse ? undefined : sourceCard
    eventSink?.emit<'worker.placed'>({
      type: 'worker.placed',
      workerId: placeResult.workerId!,
      spaceId: targetSpaceId,
      ...(useSourceCard ? { viaCardId: useSourceCard } : {}),
    })
    const actionContextWrite = {
      targetSpaceId,
      placedWorkerId: placeResult.workerId,
    }
    const targetActionContext = personSpaceUseContext({
      ...resetComputeReplaceGuards(actionContext), ...actionContextWrite, ...personActionContext,
      placementSourceCard: sourceCard,
    })
    if (actionContext) {
      actionContext.targetSpaceId = targetSpaceId
      actionContext.placedWorkerId = placeResult.workerId
    }
    const use = recordActionSpaceUse({ state, player, space: targetSpace, eventSink, sourceCard: useSourceCard, completedTransactionEvents }, { newPlacement: true, personUse: placeResult.personUse, ...(ciderWith ? { ciderWith, ciderDraws: drawingPlayerIds.length } : {}) })
    const targetLeaf: ActionFlow = {
      type: 'leaf',
      actionId: targetSpaceId,
      spaceUse: use,
      expandFlow: true,
      sourceCard: useSourceCard,
      actionContext: targetActionContext,
    }
    const beforeFlows = [
      ...(ciderWith ? drinkFlows(drawingPlayerIds, targetSpaceId) : []),
      ...collectBeforeActionSpaceUseFlows(actionHooks, state, player, targetSpace, use, targetActionContext),
    ]
    if (beforeFlows.length > 0) {
      return {
        type: 'flow',
        flow: {
          type: 'seq',
          children: [...beforeFlows, targetLeaf],
        },
        personUse: placeResult.personUse,
        extraData: { actionContextWrite },
      }
    }
    return {
      type: 'flow',
      flow: targetLeaf,
      personUse: placeResult.personUse,
      extraData: { actionContextWrite },
    }
  },
}
