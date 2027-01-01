import type { CardImpl } from '../registry'
import type { CardListenerRegistration } from '../card-listeners'
import type { ExtraSowableField, ExtraSowableCrop } from '../card-effects'
import type {
  ActionFlow, FarmTilePosition, Field, GameState, PlayerState,
} from '../../contract/types'
import type { DraftGameEvent, EventSink, FarmCropRemovedEvent, ResourceLocation } from '../../contract/events'
import { incCounter, readCardExtraData, writeCardExtraData } from './card-state'
import { defaultReapTrigger, type ReapTrigger } from '../../actions/helpers/reap-listener'
import { appendImmediateEvents } from '../../events/append'
import { BASE_SOW_AMOUNT } from '../../domain/sow-amount'
import { countFieldWater } from '../../domain/canals'
import { discardFoodFromEmptiedField, harvestFieldFood, takeFoodFromEmptiedField } from '../../domain/field'
import { getOrdinaryFieldCrops, withCropsSownLikeVegetable } from '../card-rule-contributions'

type Crop = ExtraSowableCrop

export type CardFieldStack = { crop: Crop; remaining: number }
export type CardFieldSlot = (CardFieldStack & { below?: CardFieldStack[] }) | null

export type CardFieldDef = {
  allowedCrops: readonly Crop[]
  capacity: number
}

export type CardFieldReapContext = {
  state: GameState
  player: PlayerState
  crop: Crop
  amount: number
  isLast: boolean
  cardId: string
  trigger: ReapTrigger
  sourceCard?: string
}

export type CardFieldCropRemovedContext = Omit<CardFieldReapContext, 'trigger'> & {
  reason: FarmCropRemovedEvent['reason']
  trigger?: ReapTrigger
}

export type CardFieldOptions = {
  onReap?: (ctx: CardFieldReapContext) => ActionFlow | void
  onCropRemoved?: (ctx: CardFieldCropRemovedContext) => ActionFlow | void
  extraListeners?: CardListenerRegistration[]
  acceptsOrdinaryFieldCrops?: true
  water?: number
}

const RHYTHM: Readonly<Record<Crop, number>> = BASE_SOW_AMOUNT

const validAmount = (amount: number) => Number.isSafeInteger(amount) && amount > 0

const DECK_ORDINAL: Record<string, number> = { A: 1, B: 2, C: 3, D: 4, E: 5, F: 6, G: 7, H: 8, W: 9 }
const cardFieldDefs = new Map<string, CardFieldDef>()

const CLASSIC_SLOTS_PER_CARD = 1000

export const deriveVirtualTileCol = (cardId: string, slotIdx: number): number => {
  const revised = cardId.match(/^([A-HW])(\d+)_/)
  if (revised) return DECK_ORDINAL[revised[1]]! * 1000 + Number(revised[2]) + slotIdx

  const classic = cardId.match(/^C([A-Z]{1,3})(\d{3})_/)
  if (!classic) throw new Error(`[card-field] cardId "${cardId}" not in <Deck><Number>_ format`)
  if (!Number.isSafeInteger(slotIdx) || slotIdx < 0 || slotIdx >= CLASSIC_SLOTS_PER_CARD) {
    throw new Error(`[card-field] invalid classic slot ${slotIdx} in ${cardId}`)
  }
  const deck = [...classic[1]!].reduce((n, letter) => n * 27 + letter.charCodeAt(0) - 64, 0)
  return (deck * 1000 + Number(classic[2])) * CLASSIC_SLOTS_PER_CARD + slotIdx
}

const readSlots = (
  player: PlayerState,
  cardId: string,
  def = cardFieldDefs.get(cardId),
): CardFieldSlot[] => {
  if (!def) throw new Error(`[card-field] missing definition for ${cardId}`)
  const stored = readCardExtraData<unknown>(player, cardId, 'cardFieldStacks')
  if (stored === undefined) return Array.from<CardFieldSlot>({ length: def.capacity }).fill(null)
  if (!Array.isArray(stored) || stored.length > def.capacity) {
    throw new Error(`[card-field] invalid fixed-slot state for ${cardId}`)
  }
  const slots = Array.from<CardFieldSlot>({ length: def.capacity }).fill(null)
  for (const [index, value] of stored.entries()) {
    if (value === null) continue
    if (
      !value ||
      typeof value !== 'object' ||
      !Object.hasOwn(RHYTHM, (value as CardFieldStack).crop) ||
      !Number.isSafeInteger((value as CardFieldStack).remaining) ||
      (value as CardFieldStack).remaining <= 0
    ) {
      throw new Error(`[card-field] invalid slot ${index} for ${cardId}`)
    }
    const slot = value as NonNullable<CardFieldSlot>
    if (slot.below !== undefined && (!Array.isArray(slot.below) || slot.below.some((layer) =>
      !layer || !Object.hasOwn(RHYTHM, layer.crop) || !Number.isSafeInteger(layer.remaining) || layer.remaining <= 0))) {
      throw new Error(`[card-field] invalid layers in slot ${index} for ${cardId}`)
    }
    slots[index] = { ...slot, ...(slot.below ? { below: slot.below.map((layer) => ({ ...layer })) } : {}) }
  }
  return slots
}

const writeSlots = (player: PlayerState, cardId: string, slots: CardFieldSlot[]) =>
  writeCardExtraData(player, cardId, 'cardFieldStacks', slots)

const cardFieldOptions = new Map<string, CardFieldOptions>()

const cardFieldFood = (player: PlayerState, cardId: string): number =>
  cardFieldOptions.get(cardId)?.water ? player.cardStates?.[cardId]?.counters?.food ?? 0 : 0

const removeCardFieldFood = (player: PlayerState, cardId: string, limit = Infinity): number => {
  const removed = Math.min(cardFieldFood(player, cardId), limit)
  if (removed > 0) incCounter(player, cardId, 'food', -removed)
  return removed
}

const cardFieldCrops = (cardId: string, player: PlayerState): readonly Crop[] => {
  const crops = withCropsSownLikeVegetable(player, cardFieldDefs.get(cardId)?.allowedCrops ?? [])
  if (!cardFieldOptions.get(cardId)?.acceptsOrdinaryFieldCrops) return crops
  return [...new Set([...crops, ...getOrdinaryFieldCrops(player)])]
}

const acceptsCrop = (cardId: string, player: PlayerState, crop: Crop): boolean =>
  cardFieldDefs.get(cardId)?.allowedCrops.includes(crop) === true || cardFieldCrops(cardId, player).includes(crop)

const appendFlowChildren = (children: ActionFlow[], flow: ActionFlow | undefined) => {
  if (!flow) return
  if (flow.type === 'parallel') {
    children.push(...flow.children)
    return
  }
  children.push(flow)
}

const toParallelFlow = (children: ActionFlow[]): ActionFlow | undefined =>
  children.length > 0 ? { type: 'parallel', children } : undefined

const playedCardIds = (player: PlayerState): string[] => [
  ...(player.improvements ?? []),
  ...(player.minorPlayed ?? []),
  ...(player.occupationPlayed ?? []),
]

export type LogicalFieldSlot = Readonly<{
  index: number
  tile: Readonly<FarmTilePosition>
  stack: Readonly<Field['stacks'][number]> | null
  layers: readonly Readonly<Field['stacks'][number]>[]
}>

export type LogicalField = Readonly<{
  id: string
  kind: 'farmyard' | 'card'
  row: number
  col: number
  stacks: readonly Readonly<Field['stacks'][number]>[]
  slots: readonly LogicalFieldSlot[]
  sourceCard?: string
  groupKey: string
  allowedCrops?: readonly Crop[]
  food?: number
}>

export const countFieldGoods = ({ stacks, food = 0 }: Pick<LogicalField, 'stacks' | 'food'>): number =>
  stacks.reduce((sum, { remaining }) => sum + remaining, food)

export type LogicalFieldTarget = {
  fieldId: string
  slot?: number
  layer?: number
}

export type LogicalFieldMutationTarget = LogicalFieldTarget | FarmTilePosition

export type LogicalFieldMutationOptions = {
  sourceCard?: string
  eventSink?: EventSink
  reason?: FarmCropRemovedEvent['reason']
  emitEvents?: boolean
  trigger?: ReapTrigger
  deferOwnerCallbacks?: boolean
  allowNonSowCrop?: boolean
  discardsFieldFood?: boolean
}

export type LogicalFieldMutationResult =
  | { ok: true; crop?: Crop; amount?: number; fieldFood?: number; flow?: ActionFlow; ownerCallback?: () => ActionFlow | undefined }
  | { ok: false; error: 'invalid-target' | 'invalid-amount' | 'invalid-crop' | 'occupied' | 'empty' }

type FieldFoodSource = FarmTilePosition & { sourceCard?: string }

const fieldFoodLocation = (playerId: string, { row, col, sourceCard }: FieldFoodSource): ResourceLocation =>
  sourceCard ? { kind: 'card', playerId, cardId: sourceCard } : { kind: 'field', playerId, row, col }

export const fieldFoodCollected = (
  playerId: string,
  field: FieldFoodSource,
  food: number,
  sourceCardId?: string,
): DraftGameEvent<'resource.moved'> => ({
  type: 'resource.moved',
  ...(sourceCardId ? { sourceCardId } : {}),
  resources: { food },
  from: fieldFoodLocation(playerId, field),
  to: { kind: 'player', playerId },
  reason: 'cardEffect',
})

const fieldFoodDiscarded = (
  playerId: string,
  field: FieldFoodSource,
  food: number,
  sourceCardId?: string,
): DraftGameEvent<'resource.moved'> => ({
  type: 'resource.moved',
  ...(sourceCardId ? { sourceCardId } : {}),
  resources: { food },
  from: fieldFoodLocation(playerId, field),
  to: { kind: 'supply' },
  reason: 'discard',
})

const farmyardFieldId = (field: Pick<Field, 'row' | 'col'>) =>
  `farmyard:${field.row}:${field.col}`

const freezeStack = (stack: Field['stacks'][number]) => Object.freeze({ ...stack })

const cardFarmyardFieldCards = new Set<string>()
const CARD_FARMYARD_FIELDS_KEY = 'farmyardFields'

const readCardFarmyardFieldState = (player: PlayerState, cardId: string): Field[] => {
  const stored = readCardExtraData<unknown>(player, cardId, CARD_FARMYARD_FIELDS_KEY)
  if (stored === undefined) return []
  if (!Array.isArray(stored) || stored.some((field) =>
    !field || typeof field !== 'object'
    || !Number.isSafeInteger((field as Field).row) || !Number.isSafeInteger((field as Field).col)
    || !Array.isArray((field as Field).stacks)
    || (field as Field).stacks.some((stack) =>
      !stack || !Object.hasOwn(RHYTHM, stack.kind) || !Number.isSafeInteger(stack.remaining) || stack.remaining <= 0))) {
    throw new Error(`[card-field] invalid farmyard fields for ${cardId}`)
  }
  return stored as Field[]
}

const writeCardFarmyardFieldState = (player: PlayerState, cardId: string, fields: Field[]) =>
  writeCardExtraData(player, cardId, CARD_FARMYARD_FIELDS_KEY, fields.filter((field) => field.stacks.length > 0))

export const readCardFarmyardFields = (player: PlayerState, cardId: string): readonly Readonly<Field>[] =>
  readCardFarmyardFieldState(player, cardId)
    .filter((field) => field.stacks.length > 0)
    .sort((a, b) => a.row - b.row || a.col - b.col)

export const registerCardFarmyardFields = (cardId: string) => {
  cardFarmyardFieldCards.add(cardId)
}

const playedCardFarmyardFieldCards = (player: PlayerState) =>
  [...new Set(playedCardIds(player))].filter((cardId) => cardFarmyardFieldCards.has(cardId)).sort()

export const farmyardFieldAt = (player: PlayerState, tile: FarmTilePosition): Field | undefined =>
  player.fields.find((field) => field.row === tile.row && field.col === tile.col)
  ?? playedCardFarmyardFieldCards(player).flatMap((cardId) => readCardFarmyardFieldState(player, cardId))
    .find((field) => field.row === tile.row && field.col === tile.col)

export const plantCardFarmyardField = (
  player: PlayerState,
  cardId: string,
  tile: FarmTilePosition,
  crop: Crop,
  amount: number,
): boolean => {
  if (!cardFarmyardFieldCards.has(cardId) || !validAmount(amount) || farmyardFieldAt(player, tile)) return false
  writeCardFarmyardFieldState(player, cardId, [
    ...readCardFarmyardFieldState(player, cardId),
    { row: tile.row, col: tile.col, stacks: [{ kind: crop, remaining: amount }] },
  ])
  return true
}

const toFarmyardLogicalField = (field: Field): LogicalField => {
  const stacks = Object.freeze((field.stacks ?? []).map(freezeStack))
  return Object.freeze({
    id: farmyardFieldId(field),
    kind: 'farmyard',
    row: field.row,
    col: field.col,
    stacks,
    slots: Object.freeze(stacks.map((stack, index) => Object.freeze({
      index,
      tile: Object.freeze({ row: field.row, col: field.col }),
      stack,
      layers: Object.freeze([stack]),
    }))),
    groupKey: farmyardFieldId(field),
    ...(field.food ? { food: field.food } : {}),
  })
}

export const getFarmyardFields = (player: Pick<PlayerState, 'fields'>): readonly LogicalField[] =>
  Object.freeze(
    [...player.fields]
      .sort((a, b) => a.row - b.row || a.col - b.col)
      .map((field) => toFarmyardLogicalField(field)),
  )

const getCardFarmyardFields = (player: PlayerState): readonly LogicalField[] =>
  playedCardFarmyardFieldCards(player).flatMap((cardId) =>
    readCardFarmyardFields(player, cardId).map(toFarmyardLogicalField))

const getCardFields = (player: PlayerState): readonly LogicalField[] =>
  [...new Set(playedCardIds(player))]
    .filter((cardId) => cardFieldDefs.has(cardId))
    .sort()
    .map((cardId): LogicalField => {
      const slots = readSlots(player, cardId)
      const food = cardFieldFood(player, cardId)
      const logicalSlots = Object.freeze(slots.map((slot, index) => {
        const stack = slot ? freezeStack({ kind: slot.crop, remaining: slot.remaining }) : null
        return Object.freeze({
          index,
          tile: Object.freeze({ row: -1, col: deriveVirtualTileCol(cardId, index) }),
          stack,
          layers: Object.freeze(slot
            ? [...(slot.below ?? []).map((layer) => freezeStack({ kind: layer.crop, remaining: layer.remaining })), stack!]
            : []),
        })
      }))
      return Object.freeze({
        id: `card:${cardId}`,
        kind: 'card',
        row: -1,
        col: deriveVirtualTileCol(cardId, 0),
        stacks: Object.freeze(logicalSlots.flatMap((slot) => slot.layers)),
        slots: logicalSlots,
        sourceCard: cardId,
        groupKey: cardId,
        allowedCrops: Object.freeze([...cardFieldDefs.get(cardId)!.allowedCrops]),
        ...(food > 0 ? { food } : {}),
      })
    })

export const getLogicalFields = (player: PlayerState): readonly LogicalField[] =>
  Object.freeze([
    ...[...getFarmyardFields(player), ...getCardFarmyardFields(player)].sort((a, b) => a.row - b.row || a.col - b.col),
    ...getCardFields(player),
  ])

const findCardFieldSlot = (player: PlayerState, { row, col }: FarmTilePosition): { cardId: string; slot: number } | undefined => {
  if (row !== -1) return
  for (const cardId of playedCardIds(player)) {
    const def = cardFieldDefs.get(cardId)
    if (!def) continue
    const slot = col - deriveVirtualTileCol(cardId, 0)
    if (Number.isSafeInteger(slot) && slot >= 0 && slot < def.capacity) return { cardId, slot }
  }
}

export const placeSownFieldFood = (player: PlayerState, tile: FarmTilePosition): void => {
  const field = farmyardFieldAt(player, tile)
  if (field) {
    const water = countFieldWater(player, tile)
    if (water > 0) field.food = (field.food ?? 0) + water
    return
  }
  const cardId = findCardFieldSlot(player, tile)?.cardId
  const water = cardId === undefined ? undefined : cardFieldOptions.get(cardId)?.water
  if (cardId !== undefined && water) incCounter(player, cardId, 'food', water)
}

export const harvestLogicalFieldFood = (player: PlayerState, field: LogicalField): number => {
  if (field.sourceCard === undefined) {
    const farmyardField = farmyardFieldAt(player, field)
    return farmyardField ? harvestFieldFood(player, farmyardField) : 0
  }
  const food = removeCardFieldFood(player, field.sourceCard, 1)
  player.resources.food += food
  return food
}

export const mutateLogicalFields = (
  state: GameState,
  player: PlayerState,
  options: LogicalFieldMutationOptions = {},
) => {
  const validateCardFields = () => {
    for (const cardId of playedCardIds(player)) {
      if (cardFieldDefs.has(cardId)) readSlots(player, cardId)
      if (cardFarmyardFieldCards.has(cardId)) readCardFarmyardFieldState(player, cardId)
    }
  }
  const normalizeTarget = (target: LogicalFieldMutationTarget): LogicalFieldTarget | undefined => {
    if ('fieldId' in target) return target
    const farmyard = farmyardFieldAt(player, target)
    if (farmyard) return { fieldId: farmyardFieldId(farmyard) }
    const card = findCardFieldSlot(player, target)
    return card && { fieldId: `card:${card.cardId}`, slot: card.slot }
  }
  const farmyardTarget = (target: LogicalFieldTarget) =>
    player.fields.find((field) => farmyardFieldId(field) === target.fieldId)
    ?? playedCardFarmyardFieldCards(player).flatMap((cardId) => readCardFarmyardFieldState(player, cardId))
      .find((field) => farmyardFieldId(field) === target.fieldId)
  const pruneCardFarmyardFields = () => {
    for (const cardId of playedCardFarmyardFieldCards(player)) {
      const fields = readCardFarmyardFieldState(player, cardId)
      if (fields.some((field) => field.stacks.length === 0)) writeCardFarmyardFieldState(player, cardId, fields)
    }
  }
  const cardTarget = (target: LogicalFieldTarget) => {
    if (!target.fieldId.startsWith('card:')) return
    const cardId = target.fieldId.slice('card:'.length)
    if (!playedCardIds(player).includes(cardId)) return
    const def = cardFieldDefs.get(cardId)
    if (!def) return
    const slot = target.slot ?? 0
    if (!Number.isSafeInteger(slot) || slot < 0 || slot >= def.capacity) return
    return { cardId, def, slot, slots: readSlots(player, cardId, def) }
  }
  const emit = <T extends DraftGameEvent['type']>(event: DraftGameEvent<T>) => {
    if (options.emitEvents === false) return
    if (options.eventSink) {
      options.eventSink.emitMany([event])
    } else if (Number.isSafeInteger(state.round) && state.round > 0) {
      appendImmediateEvents(state, [event], {
        actorPlayerId: player.id,
        sourceActionId: 'logical-field-mutation',
        sourceCardId: options.sourceCard,
      })
    }
  }
  const emitAdded = (
    target: Field | { cardId: string },
    crop: Crop,
    amount: number,
  ) => emit<'farm.cropAdded'>({
    type: 'farm.cropAdded',
    sourceCardId: options.sourceCard,
    crops: [{
      location: 'cardId' in target
        ? { kind: 'card', playerId: player.id, cardId: target.cardId }
        : { kind: 'field', playerId: player.id, row: target.row, col: target.col },
      crop,
      amount,
    }],
    reason: 'cardEffect',
  })
  const emitRemoved = (
    target: Field | { cardId: string },
    crop: Crop,
    amount: number,
  ) => emit<'farm.cropRemoved'>({
    type: 'farm.cropRemoved',
    sourceCardId: options.sourceCard,
    crops: [{
      location: 'cardId' in target
        ? { kind: 'card', playerId: player.id, cardId: target.cardId }
        : { kind: 'field', playerId: player.id, row: target.row, col: target.col },
      crop,
      amount,
    }],
    reason: options.reason ?? 'cardEffect',
  })
  const releaseFieldFood = (field: Field): number => {
    if (options.discardsFieldFood) {
      const discarded = discardFoodFromEmptiedField(field)
      if (discarded > 0) emit(fieldFoodDiscarded(player.id, field, discarded, options.sourceCard))
      return 0
    }
    const food = takeFoodFromEmptiedField(player, field)
    if (food > 0) emit(fieldFoodCollected(player.id, field, food, options.sourceCard))
    return food
  }
  const releaseCardFieldFood = (cardId: string, slots: CardFieldSlot[]): number => {
    if (slots.some((slot) => slot !== null)) return 0
    const food = removeCardFieldFood(player, cardId)
    if (food === 0) return 0
    const source = { row: -1, col: deriveVirtualTileCol(cardId, 0), sourceCard: cardId }
    if (options.discardsFieldFood) {
      emit(fieldFoodDiscarded(player.id, source, food, options.sourceCard))
      return 0
    }
    player.resources.food += food
    emit(fieldFoodCollected(player.id, source, food, options.sourceCard))
    return food
  }
  const cardRemovalCallback = (
    cardId: string,
    crop: Crop,
    amount: number,
    slots: CardFieldSlot[],
  ) => {
    const owner = cardFieldOptions.get(cardId)
    const isLast = !slots.some((candidate) => candidate?.crop === crop || candidate?.below?.some((layer) => layer.crop === crop))
    return (): ActionFlow | undefined => {
      const flows: ActionFlow[] = []
      if (options.reason === 'reap') {
        const reapFlow = owner?.onReap?.({
          state,
          player,
          crop,
          amount,
          isLast,
          cardId,
          trigger: options.trigger ?? defaultReapTrigger(),
          sourceCard: options.sourceCard,
        })
        if (reapFlow) appendFlowChildren(flows, reapFlow)
      }
      const removedFlow = owner?.onCropRemoved?.({
        state,
        player,
        crop,
        amount,
        isLast,
        cardId,
        reason: options.reason ?? 'cardEffect',
        ...(options.trigger ? { trigger: options.trigger } : {}),
        sourceCard: options.sourceCard,
      })
      if (removedFlow) appendFlowChildren(flows, removedFlow)
      return flows.length === 1 ? flows[0] : toParallelFlow(flows)
    }
  }
  const place = (
    requestedTarget: LogicalFieldMutationTarget,
    crop: Crop,
    amount: number,
  ): LogicalFieldMutationResult => {
    validateCardFields()
    if (!validAmount(amount)) return { ok: false, error: 'invalid-amount' }
    const target = normalizeTarget(requestedTarget)
    if (!target) return { ok: false, error: 'invalid-target' }
    const field = farmyardTarget(target)
    if (field) {
      if (target.slot === undefined) {
        if (field.stacks.length > 0) return { ok: false, error: 'occupied' }
        field.stacks.push({ kind: crop, remaining: amount })
      } else {
        if (!Number.isSafeInteger(target.slot) || target.slot < 0 || target.slot > field.stacks.length) {
          return { ok: false, error: 'invalid-target' }
        }
        field.stacks.splice(target.slot, 0, { kind: crop, remaining: amount })
      }
      emitAdded(field, crop, amount)
      return { ok: true }
    }
    const card = cardTarget(target)
    if (!card) return { ok: false, error: 'invalid-target' }
    if (!options.allowNonSowCrop && !acceptsCrop(card.cardId, player, crop)) {
      return { ok: false, error: 'invalid-crop' }
    }
    if (card.slots[card.slot]) return { ok: false, error: 'occupied' }
    card.slots[card.slot] = { crop, remaining: amount }
    writeSlots(player, card.cardId, card.slots)
    emitAdded(card, crop, amount)
    return { ok: true }
  }
  const insertBottom = (
    requestedTarget: LogicalFieldMutationTarget,
    crop: Crop,
    amount: number,
  ): LogicalFieldMutationResult => {
    validateCardFields()
    if (!validAmount(amount)) return { ok: false, error: 'invalid-amount' }
    const target = normalizeTarget(requestedTarget)
    if (!target) return { ok: false, error: 'invalid-target' }
    const field = farmyardTarget(target)
    if (field) return place({ fieldId: target.fieldId, slot: 0 }, crop, amount)
    const card = cardTarget(target)
    if (!card) return { ok: false, error: 'invalid-target' }
    const top = card.slots[card.slot]
    const [bottom, ...others] = top?.below ?? []
    card.slots[card.slot] = top
      ? { ...top, below: bottom?.crop === crop
        ? [{ ...bottom, remaining: bottom.remaining + amount }, ...others]
        : [{ crop, remaining: amount }, ...(top.below ?? [])] }
      : { crop, remaining: amount }
    writeSlots(player, card.cardId, card.slots)
    emitAdded(card, crop, amount)
    return { ok: true }
  }
  const grow = (
    requestedTarget: LogicalFieldMutationTarget,
    amount = 1,
  ): LogicalFieldMutationResult => {
    validateCardFields()
    if (!validAmount(amount)) return { ok: false, error: 'invalid-amount' }
    const target = normalizeTarget(requestedTarget)
    if (!target) return { ok: false, error: 'invalid-target' }
    const field = farmyardTarget(target)
    if (field) {
      const stack = field.stacks[target.slot ?? field.stacks.length - 1]
      if (!stack) return { ok: false, error: 'empty' }
      stack.remaining += amount
      emitAdded(field, stack.kind, amount)
      return { ok: true, crop: stack.kind, amount }
    }
    const card = cardTarget(target)
    if (!card) return { ok: false, error: 'invalid-target' }
    const stack = card.slots[card.slot]
    if (!stack) return { ok: false, error: 'empty' }
    stack.remaining += amount
    writeSlots(player, card.cardId, card.slots)
    emitAdded(card, stack.crop, amount)
    return { ok: true, crop: stack.crop, amount }
  }
  const remove = (
    requestedTarget: LogicalFieldMutationTarget,
    requestedAmount?: number,
  ): LogicalFieldMutationResult => {
    validateCardFields()
    const target = normalizeTarget(requestedTarget)
    if (!target) return { ok: false, error: 'invalid-target' }
    const field = farmyardTarget(target)
    if (field) {
      const slot = target.slot ?? field.stacks.length - 1
      const stack = field.stacks[slot]
      if (!stack) return { ok: false, error: 'empty' }
      const amount = requestedAmount ?? stack.remaining
      if (!validAmount(amount) || amount > stack.remaining) return { ok: false, error: 'invalid-amount' }
      const crop = stack.kind
      stack.remaining -= amount
      if (stack.remaining === 0) field.stacks.splice(slot, 1)
      emitRemoved(field, crop, amount)
      const fieldFood = releaseFieldFood(field)
      pruneCardFarmyardFields()
      return { ok: true, crop, amount, ...(fieldFood > 0 ? { fieldFood } : {}) }
    }
    const card = cardTarget(target)
    if (!card) return { ok: false, error: 'invalid-target' }
    const stack = card.slots[card.slot]
    if (!stack) return { ok: false, error: 'empty' }
    const below = stack.below ?? []
    const layer = target.layer ?? below.length
    if (!Number.isSafeInteger(layer) || layer < 0 || layer > below.length) return { ok: false, error: 'invalid-target' }
    const removing = layer === below.length ? stack : below[layer]!
    const amount = requestedAmount ?? removing.remaining
    if (!validAmount(amount) || amount > removing.remaining) return { ok: false, error: 'invalid-amount' }
    const crop = removing.crop
    if (layer < below.length) {
      const rest = amount === removing.remaining
        ? below.filter((_, index) => index !== layer)
        : below.map((entry, index) => index === layer ? { ...entry, remaining: entry.remaining - amount } : entry)
      card.slots[card.slot] = { crop: stack.crop, remaining: stack.remaining, ...(rest.length ? { below: rest } : {}) }
    } else if (amount === stack.remaining) {
      const next = below.at(-1)
      card.slots[card.slot] = next
        ? { ...next, ...(below.length > 1 ? { below: below.slice(0, -1) } : {}) }
        : null
    } else {
      card.slots[card.slot] = { ...stack, remaining: stack.remaining - amount }
    }
    writeSlots(player, card.cardId, card.slots)
    emitRemoved(card, crop, amount)
    const fieldFood = releaseCardFieldFood(card.cardId, card.slots)
    const removed = { ok: true as const, crop, amount, ...(fieldFood > 0 ? { fieldFood } : {}) }
    const ownerCallback = cardRemovalCallback(card.cardId, crop, amount, card.slots)
    if (options.deferOwnerCallbacks) return { ...removed, ownerCallback }
    const flow = ownerCallback()
    return { ...removed, ...(flow ? { flow } : {}) }
  }
  const replace = (
    requestedTarget: LogicalFieldMutationTarget,
    crop: Crop,
    amount: number,
  ): LogicalFieldMutationResult => {
    validateCardFields()
    if (!validAmount(amount)) return { ok: false, error: 'invalid-amount' }
    const target = normalizeTarget(requestedTarget)
    if (!target) return { ok: false, error: 'invalid-target' }
    const field = farmyardTarget(target)
    if (field) {
      const slot = target.slot ?? field.stacks.length - 1
      const previous = field.stacks[slot]
      if (!previous) return { ok: false, error: 'empty' }
      field.stacks.splice(slot, 1)
      emitRemoved(field, previous.kind, previous.remaining)
      releaseFieldFood(field)
      field.stacks.splice(slot, 0, { kind: crop, remaining: amount })
      emitAdded(field, crop, amount)
      return { ok: true }
    }
    const card = cardTarget(target)
    if (!card) return { ok: false, error: 'invalid-target' }
    if (!acceptsCrop(card.cardId, player, crop)) return { ok: false, error: 'invalid-crop' }
    const previous = card.slots[card.slot]
    if (!previous) return { ok: false, error: 'empty' }
    card.slots[card.slot] = { crop, remaining: amount, ...(previous.below ? { below: previous.below } : {}) }
    writeSlots(player, card.cardId, card.slots)
    emitRemoved(card, previous.crop, previous.remaining)
    releaseCardFieldFood(card.cardId, card.slots.map((slot, index) => index === card.slot && !previous.below?.length ? null : slot))
    emitAdded(card, crop, amount)
    const flow = cardRemovalCallback(card.cardId, previous.crop, previous.remaining, card.slots)()
    return { ok: true, ...(flow ? { flow } : {}) }
  }
  return { place, insertBottom, grow, remove, replace }
}

export const makeCardFieldImpl = (
  cardId: string,
  def: CardFieldDef,
  options?: CardFieldOptions,
): CardImpl => {
  const baseCol = deriveVirtualTileCol(cardId, 0)
  deriveVirtualTileCol(cardId, def.capacity - 1)
  cardFieldDefs.set(cardId, def)
  cardFieldOptions.set(cardId, options ?? {})

  const tileMatchesCard = (tile: FarmTilePosition): number | null => {
    if (tile.row !== -1) return null
    const i = tile.col - baseCol
    if (i < 0 || i >= def.capacity) return null
    return i
  }

  const isDoableListener: CardListenerRegistration = {
    id: `${cardId}-cardfield-isdoable-sow`,
    cardIds: [cardId],
    phases: ['isDoable'],
    actions: ['sow'],
    handler: ({ player }) => {
      if (
        getFarmyardFields(player).some((field) => field.stacks.length === 0)
        && (player.resources.grain > 0 || player.resources.vegetable > 0)
      ) return
      const slots = readSlots(player, cardId, def)
      if (slots.every((slot) => slot !== null)) return
      const hasAny = cardFieldCrops(cardId, player).some((c) => (player.resources[c] ?? 0) > 0)
      if (!hasAny) return
      return { doable: true }
    },
  }

  return {
    listeners: [isDoableListener, ...(options?.extraListeners ?? [])],
    effect: {
      id: cardId,

      onComputeSowableFields: (player): ExtraSowableField[] => {
        const slots = readSlots(player, cardId, def)
        const entries: ExtraSowableField[] = []
        for (let i = 0; i < def.capacity; i += 1) {
          if (slots[i]) continue
          entries.push({
            tile: { row: -1, col: baseCol + i },
            allowedCrops: [...cardFieldCrops(cardId, player)],
            sourceCard: cardId,
            groupKey: def.capacity > 1 ? cardId : undefined,
          })
        }
        return entries
      },

      onSowExtraField: (player, tile, crop, amount) => {
        const slotIdx = tileMatchesCard(tile)
        if (slotIdx === null) return false
        if (!acceptsCrop(cardId, player, crop)) return false
        const slots = readSlots(player, cardId, def)
        if (slots[slotIdx]) return false
        if ((player.resources[crop] ?? 0) <= 0) return false
        player.resources[crop] -= 1
        slots[slotIdx] = { crop, remaining: amount ?? RHYTHM[crop] }
        writeSlots(player, cardId, slots)
        return true
      },

    },
    reaches: [],
  } satisfies CardImpl
}
