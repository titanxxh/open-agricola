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

const storedRecords = (player: PlayerState) => readCardExtraData<HarvestSingle[]>(player, CARD_ID, RECORD_KEY) ?? []

const singleGoodFields = (state: GameState, player: PlayerState) => {
  const harvested = harvestedThisHarvest(state, player)
  const stored = storedRecords(player)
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

const recordHarvestSingles = (state: GameState, player: PlayerState): ActionFlow | undefined => {
  const next = singleGoodFields(state, player).map(recordOf)
  if (JSON.stringify(next) === JSON.stringify(storedRecords(player))) return
  return {
    type: 'leaf',
    actionId: 'special-effect',
    sourceCard: CARD_ID,
    params: { kind: 'set-extra-data', key: RECORD_KEY, value: next },
  }
}

const changedFieldKeys = (context: CardListenerContext): Set<string> => {
  const fields = getLogicalFields(context.player)
  const keys = new Set<string>()
  const add = (location: ResourceLocation) => {
    if (location.kind === 'field' && location.playerId === context.player.id) keys.add(positionKey(location))
    if (location.kind === 'card') {
      for (const field of fields) if (field.sourceCard === location.cardId) keys.add(positionKey(field))
    }
  }
  for (const event of context.actionEvents ?? []) {
    if (event.type === 'farm.sown' && 'sows' in event) event.sows.forEach((sow) => add(sow.location))
    if ((event.type === 'farm.cropAdded' || event.type === 'farm.cropRemoved') && 'crops' in event) event.crops.forEach((crop) => add(crop.location))
    if (event.type === 'resource.moved' && 'from' in event) add(event.from)
  }
  return keys
}

const forgetChangedFields: CardListenerRegistration = {
  id: 'D71-changeover-forget-changed-fields',
  cardIds: [CARD_ID],
  events: ['farm.sown', 'farm.cropAdded', 'farm.cropRemoved', 'resource.moved'],
  phases: ['after'],
  mandatory: true,
  handler: (context: CardListenerContext): ActionHookResult | void => {
    const stored = storedRecords(context.player)
    if (stored.length === 0) return
    const changed = changedFieldKeys(context)
    const kept = stored.filter((entry) => !changed.has(entry.key)).map((entry) => ({ ...entry }))
    if (kept.length === stored.length) return
    return {
      flow: {
        type: 'leaf',
        actionId: 'special-effect',
        sourceCard: CARD_ID,
        params: { kind: 'set-extra-data', key: RECORD_KEY, value: kept },
      },
      sourceCard: CARD_ID,
    }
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
