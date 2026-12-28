import { defineMinorCard } from '../card-source'
import type { CardListenerRegistration, CardListenerContext } from '../card-listeners'
import type { ActionHookPhase, ActionHookResult } from '../../actions/hooks'
import { fieldOperationFlow } from '../../actions/plans/field-operation'
import { positionKey } from '../../domain/farm'
import { getLogicalFields, type LogicalField } from '../helpers/card-field'
import { readCardExtraData } from '../helpers/card-state'
import type { CardImpl } from '../registry'
import type { ActionFlow, GameState, PlayerState } from '../../contract/types'
import type { ResourceLocation } from '../../contract/events'

const CARD_ID = 'D071_Changeover'
const RECORD_KEY = 'harvestSingles'

type HarvestSingle = { key: string; stacks: string }

const remainingGoods = (field: LogicalField) => field.stacks.reduce((sum, stack) => sum + stack.remaining, 0)

const harvestedThisHarvest = (state: GameState, player: PlayerState) => new Set(
  state.harvestReapSummary?.[player.id]?.harvestedPositions?.map(positionKey) ?? [],
)

const recordOf = (field: LogicalField): HarvestSingle => ({ key: positionKey(field), stacks: JSON.stringify(field.stacks) })

type HarvestSingles = Record<string, HarvestSingle[]>

const recordsKeptBy = (holder: PlayerState) => readCardExtraData<HarvestSingles>(holder, CARD_ID, RECORD_KEY) ?? {}

const storedRecords = (state: GameState, player: PlayerState) =>
  state.players.flatMap((holder) => recordsKeptBy(holder)[player.id] ?? [])

const singleGoodFields = (state: GameState, player: PlayerState) => {
  const harvested = harvestedThisHarvest(state, player)
  const stored = storedRecords(state, player)
  return getLogicalFields(player).filter((field) => {
    if (remainingGoods(field) !== 1) return false
    if (harvested.has(positionKey(field))) return true
    const record = recordOf(field)
    return stored.some((entry) => entry.key === record.key && entry.stacks === record.stacks)
  })
}

const eligibleFields = (state: GameState, player: PlayerState) =>
  singleGoodFields(state, player).flatMap((field) => {
    if (field.kind === 'farmyard') return [{ tile: { row: field.row, col: field.col } }]
    const slot = field.slots.find((candidate) => candidate.stack)
    return slot ? [{
      tile: slot.tile,
      sourceCard: field.sourceCard,
      groupKey: field.groupKey,
      cardFieldSlot: slot.index,
    }] : []
  })

const keepRecords = (holder: PlayerState, value: HarvestSingles): ActionFlow => ({
  type: 'leaf',
  actionId: 'special-effect',
  sourceCard: CARD_ID,
  targetPlayerId: holder.id,
  params: { kind: 'set-extra-data', key: RECORD_KEY, value, silent: true },
})

const inHand = (player: PlayerState) => player.minorHand.includes(CARD_ID)

const recordHarvestSingles = (state: GameState, holder: PlayerState): ActionFlow | undefined => {
  const seats = inHand(holder) ? state.players : [holder]
  const next: HarvestSingles = Object.fromEntries(seats.map((seat) => [seat.id, singleGoodFields(state, seat).map(recordOf)] as const)
    .filter(([, records]) => records.length > 0))
  if (JSON.stringify(next) === JSON.stringify(recordsKeptBy(holder))) return
  return keepRecords(holder, next)
}

const changedFieldKeys = (context: CardListenerContext): Map<string, Set<string>> => {
  const changed = new Map<string, Set<string>>()
  const add = (playerId: string, key: string) => {
    const keys = changed.get(playerId) ?? new Set<string>()
    keys.add(key)
    changed.set(playerId, keys)
  }
  const addLocation = (location: ResourceLocation) => {
    if (location.kind === 'field') add(location.playerId, positionKey(location))
    if (location.kind === 'card') {
      for (const seat of context.state.players) {
        for (const field of getLogicalFields(seat)) if (field.sourceCard === location.cardId) add(seat.id, positionKey(field))
      }
    }
  }
  for (const event of context.actionEvents ?? []) {
    if (event.type === 'farm.sown' && 'sows' in event) event.sows.forEach((sow) => addLocation(sow.location))
    if ((event.type === 'farm.cropAdded' || event.type === 'farm.cropRemoved') && 'crops' in event) event.crops.forEach((crop) => addLocation(crop.location))
    if (event.type === 'resource.moved' && 'from' in event) addLocation(event.from)
  }
  return changed
}

const forgetChangedFields: CardListenerRegistration = {
  id: 'D71-changeover-forget-changed-fields',
  cardIds: [CARD_ID],
  zones: ['hand', 'played'],
  events: ['farm.sown', 'farm.cropAdded', 'farm.cropRemoved', 'resource.moved'],
  phases: ['after'],
  scope: 'any',
  mandatory: true,
  handler: (context: CardListenerContext): ActionHookResult | void => {
    const holder = context.ownerPlayer ?? context.player
    const stored = recordsKeptBy(holder)
    if (Object.keys(stored).length === 0) return
    const changed = changedFieldKeys(context)
    const kept: HarvestSingles = Object.fromEntries(Object.entries(stored)
      .map(([playerId, records]) => [playerId, records
        .filter((entry) => !changed.get(playerId)?.has(entry.key))
        .map((entry) => ({ ...entry }))] as const)
      .filter(([, records]) => records.length > 0))
    if (JSON.stringify(kept) === JSON.stringify(stored)) return
    return { flow: keepRecords(holder, kept), sourceCard: CARD_ID, countCardUse: false }
  },
}

const anytimeListener: CardListenerRegistration = {
  id: 'D71-changeover-anytime',
  cardIds: [CARD_ID],
  actions: ['anytime'],
  phases: ['anytime' as ActionHookPhase],
  handler: (context: CardListenerContext): ActionHookResult | void => {
    const fields = eligibleFields(context.state, context.player)
    if (fields.length === 0) return
    return {
      flow: {
        type: 'seq',
        children: [
          fieldOperationFlow(CARD_ID, { kind: 'remove-top', amount: 1, gain: {} }, fields.map(({ tile, ...metadata }) => ({ ...tile, ...metadata }))),
          {
            type: 'leaf',
            actionId: 'sow',
            sourceCard: CARD_ID,
            optional: true,
            actionContext: { allowedFields: 'fromSelectedFields', sourceCard: CARD_ID },
          },
          {
            type: 'leaf',
            actionId: 'special-effect',
            sourceCard: CARD_ID,
            params: { kind: 'set-extra-data', key: 'selectedPositions', value: undefined },
          },
        ],
      },
      sourceCard: CARD_ID,
    }
  },
}

const cardImpl = {
  listeners: [anytimeListener, forgetChangedFields],
  effect: {
    id: CARD_ID,
    handHooks: ['onAfterReap'],
    onAfterReap: (state, player) => recordHarvestSingles(state, player),
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const D071_Changeover = defineMinorCard({
  presentation: { stack: true },
  meta: {
    id: CARD_ID,
    name: 'Changeover',
    deck: 'D',
    number: 71,
    category: 'CROP_PROVIDER',
    desc: ['At any time, if a <FIELD> contains exactly 1 good as a result of a harvest, you can discard that good and immediately take a __Sow__ action limited to that <FIELD>.'],
    cost: {},
  },
  impl: cardImpl,
})

export const D071_Changeover_impl = D071_Changeover.impl
