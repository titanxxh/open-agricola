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
  baseUnitCost, countAffordableUnits, describeUnitPayments, readUnitLimit, recordUnitDiscount, refreshUnitPayment, settleUnitPayment,
  type UnitPurchase,
} from '../helpers/unit-purchase'

const canalPurchase: UnitPurchase = { actionId: 'build-canals', optionPrefix: 'pay:canals', unitCost: {} }

type CanalContext = Pick<ActionAvailabilityContext, 'state' | 'player'>
  & Partial<Pick<ActionMutationContext, 'space' | 'sourceCard' | 'actionHooks' | 'params' | 'actionContext'>>

export const canalSelection = (context: CanalContext) => {
  const { state, player } = context
  return buildCanalFarmInteraction(
    player, countAffordableUnits(canalPurchase, context, countCanalsLeftInSupply(state.players)),
  )
}

const buildCanals = (context: ActionMutationContext, edges: string[], choice?: string): ActionExecutionResult => {
  const { player, space, sourceCard, eventSink } = context
  const validation = validateCanalSelection(player, edges, canalSelection(context).maxSelections)
  if (!validation.ok) return { type: 'fail', errorKey: validation.code, recoverable: true }
  const paymentId = crypto.randomUUID()
  const payment = settleUnitPayment(canalPurchase, context, edges.length, { choice, paymentId, farmPayload: { edges } })
  if (payment.type !== 'selected') return payment
  const farmOperation = commitFarmOperation(player, { kind: 'canals', edges, sourceCardId: sourceCard }, eventSink)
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
  canBeExecutedByPlayer: (state, player, context) => canalSelection({ ...context, state, player }).maxSelections > 0,
  previewEffect: (context) => {
    const actionNameKey = 'actions.build-canals.name'
    if (context.previewMode === 'base') {
      const max = readUnitLimit(context)
      return { kind: 'unitCost', unit: 'canal', actionNameKey, resourcesPaid: baseUnitCost(canalPurchase, context, 1) ?? {}, ...(max ? { max } : {}) }
    }
    return {
      kind: 'actionCosts',
      actionNameKey,
      options: Array.from({ length: canalSelection(context).maxSelections }, (_, index) =>
        describeUnitPayments(canalPurchase, context, index + 1)),
    }
  },
  projectInteractionRequest: (context, request) => {
    if (!context.afterAnytime) return { request }
    if (request.kind === 'farm-select') return { request: { ...request, farm: canalSelection(context) } }
    if (request.kind !== 'choice') return { request }
    const edges = readStringEdges(context.actionContext?.farmPayload) ?? []
    const stillFits = validateCanalSelection(context.player, edges, canalSelection(context).maxSelections).ok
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
