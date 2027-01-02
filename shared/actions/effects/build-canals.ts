import type {
  ActionAvailabilityContext,
  ActionDefinition,
  ActionExecutionResult,
  ActionMutationContext,
} from '../../contract/types'
import { countCanalsLeftInSupply, validateCanalSelection } from '../../domain/canals'
import { commitFarmOperation } from '../../domain/farm-operations'
import { buildCanalFarmInteraction } from '../../domain/farmyard-interaction'
import { readStringEdges } from '../helpers/canal-edges'
import { buildInternalPayChild } from '../helpers/pay-child'
import {
  baseUnitCost, countAffordableUnits, describeUnitPayments, readUnitActionContext, readUnitLimit, recordUnitDiscount, refreshUnitPayment, settleUnitPayment,
  type UnitPurchase,
} from '../helpers/unit-purchase'

const canalPurchase: UnitPurchase = { actionId: 'build-canals', optionPrefix: 'pay:canals', unitCost: {} }

type CanalContext = Pick<ActionAvailabilityContext, 'state' | 'player'>
  & Partial<Pick<ActionMutationContext, 'space' | 'sourceCard' | 'actionHooks' | 'params' | 'actionContext'>>

const canalSupply = (context: CanalContext) => {
  const { state, player } = context
  const id = readUnitActionContext(context)?.futureMeepleId
  if (typeof id !== 'string') return { available: countCanalsLeftInSupply(state) }
  const reservation = state.futureMeeples.find(entry =>
    entry.id === id && entry.round === state.round && entry.playerId === player.id && (entry.resources.canal ?? 0) > 0)
  return { available: reservation ? 1 : 0, reservation }
}

export const canalSelection = (context: CanalContext) => {
  const farm = buildCanalFarmInteraction(
    context.player, countAffordableUnits(canalPurchase, context, canalSupply(context).available),
  )
  const min = readUnitActionContext(context)?.minSelections
  return typeof min === 'number' ? { ...farm, minSelections: Math.max(1, Math.floor(min)) } : farm
}

const validateBuild = (context: CanalContext, edges: string[]) => {
  const { minSelections = 1, maxSelections } = canalSelection(context)
  if (edges.length < minSelections) return { ok: false, code: 'NO_SELECTION' } as const
  return validateCanalSelection(context.player, edges, maxSelections)
}

const buildCanals = (context: ActionMutationContext, edges: string[], choice?: string): ActionExecutionResult => {
  const { player, space, sourceCard, eventSink } = context
  const validation = validateBuild(context, edges)
  if (!validation.ok) return { type: 'fail', errorKey: validation.code, recoverable: true }
  const paymentId = crypto.randomUUID()
  const payment = settleUnitPayment(canalPurchase, context, edges.length, { choice, paymentId, farmPayload: { edges } })
  if (payment.type !== 'selected') return payment
  const farmOperation = commitFarmOperation(player, { kind: 'canals', edges, sourceCardId: sourceCard }, eventSink)
  const { reservation } = canalSupply(context)
  if (reservation) reservation.resources = { ...reservation.resources, canal: reservation.resources.canal! - edges.length }
  recordUnitDiscount(player, payment.quote)
  eventSink?.emit<'farm.canalsBuilt'>({
    type: 'farm.canalsBuilt',
    actorPlayerId: player.id,
    targetPlayerId: player.id,
    sourceActionId: space.id,
    ...(sourceCard ? { sourceCardId: sourceCard } : {}),
    paymentId,
    edges,
  })
  return {
    type: 'ok',
    farmOperations: [farmOperation],
    extraData: { builtCanals: edges },
    ...(payment.payChild ? { internalChildren: { beforeHostListeners: [buildInternalPayChild(payment.payChild)] } } : {}),
  }
}

export const buildCanalsAction: ActionDefinition = {
  id: 'build-canals',
  nameKey: 'actions.build-canals.name',
  descriptionKey: 'actions.build-canals.description',
  roundAvailable: 1,
  gainPerRound: {},
  canBeExecutedByPlayer: (state, player, context) => {
    const { minSelections = 1, maxSelections } = canalSelection({ ...context, state, player })
    return maxSelections >= minSelections
  },
  previewEffect: (context) => {
    const actionNameKey = 'actions.build-canals.name'
    if (context.previewMode === 'base') {
      const max = readUnitLimit(context)
      return { kind: 'unitCost', unit: 'canal', actionNameKey, resourcesPaid: baseUnitCost(canalPurchase, context, 1) ?? {}, ...(max ? { max } : {}) }
    }
    const { minSelections = 1, maxSelections } = canalSelection(context)
    return {
      kind: 'actionCosts',
      actionNameKey,
      options: Array.from({ length: maxSelections - minSelections + 1 }, (_, index) =>
        describeUnitPayments(canalPurchase, context, index + minSelections)),
    }
  },
  projectInteractionRequest: (context, request) => {
    if (!context.afterAnytime) return { request }
    if (request.kind === 'farm-select') return { request: { ...request, farm: canalSelection(context) } }
    if (request.kind !== 'choice') return { request }
    const edges = readStringEdges(context.actionContext?.farmPayload) ?? []
    const stillFits = validateBuild(context, edges).ok
    return { request: refreshUnitPayment(canalPurchase, context, stillFits ? edges.length : undefined, request) }
  },
  execute: (context): ActionExecutionResult => ({
    type: 'request',
    request: {
      kind: 'farm-select',
      farm: canalSelection(context),
      options: [{ value: 'confirm', labelKey: 'ui.interactionCanalConfirm' }],
    },
    promptKey: 'ui.interactionCanalSelect',
  }),
  resolveChoice: (context, choice, payload): ActionExecutionResult => {
    const paying = choice.startsWith(`${canalPurchase.optionPrefix}:`)
    const edges = paying ? readStringEdges(context.actionContext?.farmPayload) : choice === 'confirm' ? readStringEdges(payload) : undefined
    return edges
      ? buildCanals(context, edges, paying ? choice : undefined)
      : { type: 'fail', errorKey: 'INVALID_EDGE', recoverable: true }
  },
}
