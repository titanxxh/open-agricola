import type { FieldCrop } from '../../contract/field-crops'
import type { ActionHookRegistry } from '../hooks'
import type { ActionDefinition, ActionExecutionResult, ActionFlow, GameState, HarvestReapSummary, PlayerState } from '../../contract/types'
import type { EventSink } from '../../contract/events'
import { fieldTopStack } from '../../domain/field'
import { growFruitTrees } from '../../domain/fruit-trees'
import { computeHarvestCount, harvestSupplySource } from '../helpers/harvest-count-registry'
import { fieldFoodCollected, getLogicalFields, harvestLogicalFieldFood, mutateLogicalFields, type LogicalField } from '../../cards/helpers/card-field'
import { hasFieldPhaseYield, takeOneOfEachNonFieldCrop } from '../../cards/helpers/non-field-crops'
import { grantCardEffectGain } from './gain'
import {
  defaultReapTrigger,
  dispatchReapListeners,
  type ReapedCropAmounts,
  type ReapListenerOptions,
  type ReapTrigger,
  type ReapReceipt,
} from '../helpers/reap-listener'

export { dispatchReapListeners, type ReapTrigger } from '../helpers/reap-listener'

export type ReapHarvestCount = {
  count: number
  sources?: string[]
  tags?: string[]
  scope?: 'top-stack' | 'field'
  extraCrops?: FieldCrop[]
}

export type ReapOptions = ReapListenerOptions & {
  harvestCounts?: Record<string, ReapHarvestCount>
  fieldsOnly?: boolean
}

const fieldKey = (row: number, col: number) => `${row}-${col}`

const appendHarvestedPosition = (
  reapSummary: HarvestReapSummary,
  row: number,
  col: number,
) => {
  if (reapSummary.harvestedPositions?.some((pos) => pos.row === row && pos.col === col)) return
  reapSummary.harvestedPositions!.push({ row, col })
}

const appendHarvestedCrop = (
  reapSummary: HarvestReapSummary,
  row: number,
  col: number,
  crop: FieldCrop,
  amount: number,
  sources: string[],
) => {
  if (amount <= 0) return
  const existing = reapSummary.harvestedCrops!.find((entry) =>
    entry.row === row && entry.col === col && entry.crop === crop,
  )
  if (existing) {
    existing.amount += amount
    existing.sources = [...new Set([...existing.sources, ...sources])]
    return
  }
  reapSummary.harvestedCrops!.push({ row, col, crop, amount, sources })
}

const appendHarvestCountApplication = (
  reapSummary: HarvestReapSummary,
  row: number,
  col: number,
  crop: FieldCrop,
  count: number,
  sources: string[],
  tags: string[],
  scope: 'top-stack' | 'field',
) => {
  const existing = reapSummary.harvestCountApplications!.find((entry) =>
    entry.row === row && entry.col === col && entry.crop === crop && entry.scope === scope,
  )
  if (existing) {
    existing.count += count
    existing.sources = [...new Set([...existing.sources, ...sources])]
    existing.tags = [...new Set([...existing.tags, ...tags])]
    return
  }
  reapSummary.harvestCountApplications!.push({ row, col, crop, count, sources, tags, scope })
}

const planFieldReap = (
  state: GameState,
  player: PlayerState,
  logicalField: LogicalField,
  options: ReapOptions,
) => {
  const occupiedSlots = logicalField.slots.filter((slot) => slot.stack !== null)
  if (occupiedSlots.length === 0) return undefined
  const slots = occupiedSlots.flatMap((slot) => slot.layers.map((stack, layerIndex) => ({
    ...slot,
    stack,
    layerIndex,
    key: `${slot.index}:${layerIndex}`,
    top: layerIndex === slot.layers.length - 1,
  })))
  const field = {
    row: logicalField.row,
    col: logicalField.col,
    stacks: logicalField.stacks.map((stack) => ({ ...stack })),
  }
  const override = options.harvestCounts?.[fieldKey(field.row, field.col)]
  const harvestCount = override ?? computeHarvestCount(state, player, field, {
    baseCount: logicalField.kind === 'card' ? occupiedSlots.length : 1,
    logicalField,
  })
  const count = Math.max(0, Math.floor(harvestCount.count))
  let remainingCount = count
  const sources = harvestCount.sources?.length ? harvestCount.sources : ['base']
  const tags = harvestCount.tags ?? []
  const scope = harvestCount.scope ?? 'top-stack'
  const supplyInsteadOfField = tags.includes('supply-instead-of-field') && !tags.includes('full-field-reap')
  const planned = new Map<string, number>()
  const suppliedTop = supplyInsteadOfField ? fieldTopStack(field) : undefined
  const suppliedSlot = suppliedTop?.kind === 'grain' && suppliedTop.remaining > 0
    ? slots.at(-1)
    : undefined
  const orderedSlots = logicalField.kind === 'card'
    ? [...slots].sort((a, b) => a.index - b.index || b.layerIndex - a.layerIndex)
    : [...slots].reverse()
  const available = (slot: typeof slots[number]) => Math.max(
    0,
    slot.stack.remaining - (slot.key === suppliedSlot?.key ? 1 : 0) - (planned.get(slot.key) ?? 0),
  )
  const allocate = (slot: typeof slots[number], limit = remainingCount) => {
    const amount = Math.min(available(slot), remainingCount, limit)
    if (amount <= 0) return
    planned.set(slot.key, (planned.get(slot.key) ?? 0) + amount)
    remainingCount -= amount
  }
  if (logicalField.kind === 'card' && scope !== 'field') {
    const topSlots = orderedSlots.filter((slot) => slot.top)
    topSlots.forEach((slot) => allocate(slot, 1))
    harvestCount.extraCrops?.forEach((crop) => {
      const slot = topSlots.find((candidate) => candidate.stack.kind === crop && available(candidate) > 0)
      if (slot) allocate(slot, 1)
    })
  }
  orderedSlots.forEach((slot) => allocate(slot))
  return { field, slots, orderedSlots, planned, count, sources, tags, scope, suppliedSlot }
}

export const plannedReapCrops = (state: GameState, player: PlayerState, options: ReapOptions = {}) =>
  getLogicalFields(player).flatMap((logicalField) => {
    const plan = planFieldReap(state, player, logicalField, options)
    return (plan?.orderedSlots ?? []).flatMap((slot) => {
      const amount = plan?.planned.get(slot.key) ?? 0
      return amount > 0 ? [{ logicalField, slot, crop: slot.stack.kind, amount }] : []
    })
  })

const harvestFruitTrees = (
  player: PlayerState,
  reapSummary: HarvestReapSummary,
  reapedCropAmounts: ReapedCropAmounts,
  eventSink: EventSink | undefined,
  trigger: ReapTrigger,
): number => {
  const { grown, levels, fruit } = growFruitTrees(player, { harvest: trigger.phase === 'harvest' }, eventSink)
  if (grown.length > 0) eventSink?.emit<'farm.fruitTreesChanged'>({
    type: 'farm.fruitTreesChanged', actorPlayerId: player.id, targetPlayerId: player.id,
    change: 'grow', trees: grown, levels, trigger,
  })
  if (fruit === 0) return 0
  player.resources.fruit = (player.resources.fruit ?? 0) + fruit
  reapSummary.resources.fruit = (reapSummary.resources.fruit ?? 0) + fruit
  reapedCropAmounts.fruit = (reapedCropAmounts.fruit ?? 0) + fruit
  eventSink?.emit<'resource.moved'>({
    type: 'resource.moved', resources: { fruit }, from: { kind: 'supply' }, to: { kind: 'player', playerId: player.id },
    reason: 'reap', yieldSource: 'fruitTree', trigger,
  })
  return fruit
}

export const reap = (
  state: GameState,
  player: PlayerState,
  eventSink?: EventSink,
  options: ReapOptions = {},
  actionHooks?: ActionHookRegistry,
): ActionExecutionResult & { reapSummary: HarvestReapSummary; treeFruit: number; reactionFlow?: ActionFlow } => {
  const trigger = options.trigger ?? defaultReapTrigger()
  const reapSummary: HarvestReapSummary = {
    resources: {},
    grainFields: 0,
    vegetableFields: 0,
    harvestedCrops: [],
    harvestCountApplications: [],
    harvestedPositions: [],
  }
  const reapedCropAmounts: ReapedCropAmounts = {}
  const suppliedCrops = new Map<string, Partial<Record<FieldCrop, number>>>()
  const countedFieldCrops = new Set<string>()
  const reactionChildren: ActionFlow[] = []
  const ownerReactionChildren: ActionFlow[] = []
  const ownerCallbacks: Array<() => ActionFlow | undefined> = []
  const appendReactionFlow = (flow: ActionFlow | undefined, children = reactionChildren) => {
    if (!flow) return
    if (flow.type === 'parallel') {
      children.push(...flow.children)
      return
    }
    children.push(flow)
  }
  const mutations = mutateLogicalFields(state, player, {
    sourceCard: options.sourceCard,
    reason: 'reap',
    trigger,
    emitEvents: false,
    deferOwnerCallbacks: true,
  })
  for (const logicalField of getLogicalFields(player)) {
    const plan = planFieldReap(state, player, logicalField, options)
    if (!plan) continue
    const { field, slots, orderedSlots, planned, count, sources, tags, scope, suppliedSlot } = plan
    if (suppliedSlot?.stack) {
      appendHarvestCountApplication(
        reapSummary,
        suppliedSlot.tile.row,
        suppliedSlot.tile.col,
        suppliedSlot.stack.kind,
        0,
        sources,
        tags,
        scope,
      )
    }
    if (count === 0 && tags.length > 0) {
      const top = slots.at(-1)
      if (top?.stack && top.stack.remaining > 0) {
        appendHarvestCountApplication(
          reapSummary,
          top.tile.row,
          top.tile.col,
          top.stack.kind,
          0,
          sources,
          tags,
          scope,
        )
      }
    }

    const harvested = planned.size > 0 || suppliedSlot !== undefined
    let fieldFood = harvested ? harvestLogicalFieldFood(player, logicalField) : 0
    const collectFieldFood = () => {
      const collected = fieldFood
      fieldFood = 0
      if (collected > 0) {
        reapSummary.fieldFood = (reapSummary.fieldFood ?? 0) + collected
        appendHarvestedPosition(reapSummary, logicalField.row, logicalField.col)
      }
      return collected
    }
    for (const slot of orderedSlots) {
      const amount = planned.get(slot.key) ?? 0
      if (amount <= 0 || !slot.stack) continue
      const supplySource = harvestSupplySource({ state, player, field, logicalField, crop: slot.stack.kind })
      if (supplySource) {
        const supplied = suppliedCrops.get(supplySource) ?? {}
        supplied[slot.stack.kind] = (supplied[slot.stack.kind] ?? 0) + amount
        suppliedCrops.set(supplySource, supplied)
        continue
      }
      const removed = mutations.remove({ fieldId: logicalField.id, slot: slot.index, layer: slot.layerIndex }, amount)
      if (!removed.ok || !removed.crop) {
        throw new Error(`[reap] failed to persist ${logicalField.id} slot ${slot.index}`)
      }
      const kind = removed.crop
      fieldFood += removed.fieldFood ?? 0
      const food = collectFieldFood()
      const cropEvent = {
        location: logicalField.kind === 'card'
          ? { kind: 'card' as const, playerId: player.id, cardId: logicalField.sourceCard! }
          : { kind: 'field' as const, playerId: player.id, row: field.row, col: field.col },
        crop: kind,
        amount,
      }
      player.resources[kind] = (player.resources[kind] ?? 0) + amount
      reapSummary.resources[kind] = (reapSummary.resources[kind] ?? 0) + amount
      reapedCropAmounts[kind] = (reapedCropAmounts[kind] ?? 0) + amount
      const countedFieldCropKey = `${logicalField.id}-${kind}`
      if (kind === 'grain') {
        if (!countedFieldCrops.has(countedFieldCropKey)) {
          reapSummary.grainFields += 1
          countedFieldCrops.add(countedFieldCropKey)
        }
      } else if (kind === 'vegetable') {
        if (!countedFieldCrops.has(countedFieldCropKey)) {
          reapSummary.vegetableFields += 1
          countedFieldCrops.add(countedFieldCropKey)
        }
      }
      appendHarvestedCrop(reapSummary, slot.tile.row, slot.tile.col, kind, amount, sources)
      appendHarvestCountApplication(reapSummary, slot.tile.row, slot.tile.col, kind, amount, sources, tags, scope)
      appendHarvestedPosition(reapSummary, logicalField.row, logicalField.col)
      eventSink?.emit<'farm.cropRemoved'>({
        type: 'farm.cropRemoved',
        sourceCardId: logicalField.sourceCard ?? options.sourceCard,
        crops: [cropEvent],
        reason: 'reap',
        trigger,
      })
      eventSink?.emit<'resource.moved'>({
        type: 'resource.moved',
        resources: { [kind]: amount, ...(food > 0 ? { food: food + (kind === 'food' ? amount : 0) } : {}) },
        from: cropEvent.location,
        to: { kind: 'player', playerId: player.id },
        reason: 'reap',
        trigger,
        sourceCardId: logicalField.sourceCard ?? options.sourceCard,
      })
      if (removed.ownerCallback) ownerCallbacks.push(removed.ownerCallback)
    }
    const food = collectFieldFood()
    if (food > 0) eventSink?.emit<'resource.moved'>({
      ...fieldFoodCollected(player.id, logicalField, food, options.sourceCard), reason: 'reap', trigger,
    })
  }

  for (const { sourceCard, tile, crop } of options.fieldsOnly ? [] : takeOneOfEachNonFieldCrop(player)) {
    const location = { kind: 'card' as const, playerId: player.id, cardId: sourceCard }
    player.resources[crop] = (player.resources[crop] ?? 0) + 1
    reapSummary.resources[crop] = (reapSummary.resources[crop] ?? 0) + 1
    reapedCropAmounts[crop] = (reapedCropAmounts[crop] ?? 0) + 1
    reapSummary.harvestedCrops!.push({ row: tile.row, col: tile.col, crop, amount: 1, sources: ['base'], nonField: true })
    eventSink?.emit<'farm.cropRemoved'>({
      type: 'farm.cropRemoved', sourceCardId: sourceCard, crops: [{ location, crop, amount: 1 }], reason: 'reap', trigger,
    })
    eventSink?.emit<'resource.moved'>({
      type: 'resource.moved', resources: { [crop]: 1 }, from: location, to: { kind: 'player', playerId: player.id },
      reason: 'reap', trigger, sourceCardId: sourceCard,
    })
  }

  const treeFruit = options.fieldsOnly ? 0 : harvestFruitTrees(player, reapSummary, reapedCropAmounts, eventSink, trigger)

  const pendingCrops: Partial<Record<FieldCrop, number>> = {}
  for (const [sourceCard, crops] of suppliedCrops) {
    if (options.afterCompletion === 'action') {
      grantCardEffectGain(eventSink, player, sourceCard, crops, trigger)
      continue
    }
    reactionChildren.push({ type: 'leaf', actionId: 'gain', sourceCard, targetPlayerId: player.id, params: crops })
    for (const [crop, amount] of Object.entries(crops) as [FieldCrop, number][]) {
      pendingCrops[crop] = (pendingCrops[crop] ?? 0) + amount
    }
  }
  appendReactionFlow(dispatchReapListeners(state, player, reapedCropAmounts, { ...options, fieldFood: reapSummary.fieldFood, treeFruit }, actionHooks))
  const shiftPendingCrops = (sign: 1 | -1) => {
    for (const [crop, amount] of Object.entries(pendingCrops) as [FieldCrop, number][]) {
      player.resources[crop] = (player.resources[crop] ?? 0) + sign * amount
    }
  }
  shiftPendingCrops(1)
  try {
    for (const ownerCallback of ownerCallbacks) {
      const flow = ownerCallback()
      if (flow) ownerReactionChildren.push({ ...flow, targetPlayerId: flow.targetPlayerId ?? player.id })
    }
  } finally {
    shiftPendingCrops(-1)
  }
  reactionChildren.push(...ownerReactionChildren)

  return {
    type: 'ok',
    reapSummary,
    treeFruit,
    ...(reactionChildren.length > 0 ? { reactionFlow: { type: 'parallel' as const, children: reactionChildren } } : {}),
  }
}

const appendFlowChildren = (children: ActionFlow[], flow: ActionFlow | undefined) => {
  if (!flow) return
  if (flow.type === 'parallel') {
    children.push(...flow.children)
    return
  }
  children.push(flow)
}

const readActionTrigger = (
  actionContext: Record<string, unknown> | undefined,
  sourceCard: string | undefined,
): ReapTrigger => {
  const raw = actionContext?.trigger
  const trigger = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {}
  const phase = typeof trigger.phase === 'string' ? trigger.phase : 'harvest'
  return {
    phase,
    ...(typeof trigger.actionId === 'string' ? { actionId: trigger.actionId } : {}),
    ...(typeof trigger.cardId === 'string'
      ? { cardId: trigger.cardId }
      : sourceCard
        ? { cardId: sourceCard }
        : {}),
  }
}

export const reapAction: ActionDefinition = {
  id: 'reap',
  nameKey: 'actions.reap.name',
  descriptionKey: 'actions.reap.description',
  previewEffect: ({ actionContext, sourceCard }) => ({ kind: 'harvestFields', privatePhase: readActionTrigger(actionContext, sourceCard).phase === 'private-field-phase' }),
  roundAvailable: 1,
  gainPerRound: {},
  canBeExecutedByPlayer: (_state, player, context) => context?.actionContext?.fieldsOnly === true
    ? getLogicalFields(player).some((field) => field.stacks.length > 0)
    : hasFieldPhaseYield(player),
  execute: ({ state, player, sourceCard, actionContext, eventSink, actionHooks }) => {
    const trigger = readActionTrigger(actionContext, sourceCard)
    if (!reapAction.canBeExecutedByPlayer(state, player, { actionHooks, sourceCard, actionContext })) {
      return { type: 'fail', errorKey: 'log.action' }
    }

    const result = reap(state, player, eventSink, {
      trigger, sourceCard, afterCompletion: 'action', fieldsOnly: actionContext?.fieldsOnly === true,
    }, actionHooks)
    const reactionChildren: ActionFlow[] = []
    appendFlowChildren(reactionChildren, result.reactionFlow)

    const extraData = {
      reapSummary: result.reapSummary,
      reapedCropAmounts: result.reapSummary.resources,
      ...(result.reapSummary.fieldFood ? { fieldFood: result.reapSummary.fieldFood } : {}),
      ...(result.treeFruit > 0 ? { treeFruit: result.treeFruit } : {}),
      trigger,
      sourceCard,
    } satisfies ReapReceipt & { reapSummary: HarvestReapSummary }
    if (reactionChildren.length > 0) {
      return { type: 'flow', flow: { type: 'parallel', children: reactionChildren }, extraData }
    }
    return {
      type: 'ok',
      resourcesGained: result.reapSummary.resources,
      extraData,
    }
  },
}
