import { defineMinorCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import type { CardImpl } from '../registry'
import type { ActionFlow, PlayerState } from '../../contract/types'
import { isUnconditionalSow } from '../../actions/effects/sow'
import { positionKey } from '../../domain/farm'
import { BASE_SOW_AMOUNT } from '../../domain/sow-amount'
import { createEventQuery } from '../../events/query'
import { getLogicalFields, mutateLogicalFields, type LogicalFieldSlot } from '../helpers/card-field'
import { readCardExtraData } from '../helpers/card-state'
import { payLeaf } from '../helpers/pay-gain-node'

const CARD_ID = 'H065_Scarecrow'
const SELECTED_KEY = 'selectedPositions'

const isNewGrain = (slot: LogicalFieldSlot) => slot.layers.length === 1 && slot.stack?.kind === 'grain'

const newGrainSlots = (player: PlayerState, sown: ReadonlyMap<string, string>) => getLogicalFields(player)
  .filter(field => field.slots.every(slot => !slot.stack || (slot.layers.length === 1 && sown.has(positionKey(slot.tile)))))
  .flatMap(field => field.slots.filter(slot => isNewGrain(slot) && sown.get(positionKey(slot.tile)) === 'grain'))
  .map(slot => positionKey(slot.tile))

const selectedSlots = (player: PlayerState) => {
  const selected = new Set(readCardExtraData<string[]>(player, CARD_ID, SELECTED_KEY) ?? [])
  return getLogicalFields(player).flatMap(field => field.slots
    .filter(slot => selected.has(positionKey(slot.tile)) && isNewGrain(slot))
    .map(slot => ({ key: positionKey(slot.tile), field, slot })))
}

const selectFields = (value: string[] | undefined): ActionFlow => ({
  type: 'leaf',
  actionId: 'special-effect',
  sourceCard: CARD_ID,
  params: { kind: 'set-extra-data', key: SELECTED_KEY, value, silent: true },
})

const listener: CardListenerRegistration = {
  id: `${CARD_ID}-after-sow`,
  cardIds: [CARD_ID],
  actions: ['sow'],
  phases: ['after'],
  handler: ({ actionContext, player, ownActionEvents, actionEvents }) => {
    if (!isUnconditionalSow(actionContext, player) || player.resources.wood < 1 || player.resources.grain < 1) return
    const sown = new Map(createEventQuery(ownActionEvents ?? actionEvents ?? []).filter('farm.sown')
      .flatMap(event => event.sows)
      .flatMap(({ location, crop }) =>
        location.kind === 'field' && location.playerId === player.id ? [[positionKey(location), crop] as const] : []))
    const keys = newGrainSlots(player, sown)
    if (!keys.length) return
    return {
      sourceCard: CARD_ID,
      flow: {
        type: 'seq',
        optional: true,
        children: [
          payLeaf({ cardId: CARD_ID, cost: { wood: 1 } }),
          selectFields(keys),
          {
            type: 'leaf',
            actionId: 'sow',
            sourceCard: CARD_ID,
            actionContext: {
              allowedFields: 'fromSelectedFields',
              sourceCard: CARD_ID,
              cropType: 'grain',
              minSelections: 1,
              maxSelections: 1,
              autoResolveSingleSelection: true,
              trueAction: false,
            },
          },
          selectFields(undefined),
        ],
      },
    }
  },
}

const cardImpl = {
  prerequisiteCheck: player => getLogicalFields(player).some(field => field.stacks.length === 0),
  listeners: [listener],
  effect: {
    id: CARD_ID,
    onComputeSowableFields: player => selectedSlots(player).map(({ field, slot }) => ({
      tile: slot.tile,
      allowedCrops: ['grain'],
      sourceCard: field.sourceCard ?? CARD_ID,
      groupKey: field.groupKey,
      isField: true,
    })),
    onSowExtraField: (player, tile, crop, amount, state) => {
      if (!state || crop !== 'grain' || player.resources.grain < 1) return false
      const site = selectedSlots(player).find(entry => entry.key === positionKey(tile))
      if (!site) return false
      const target = { fieldId: site.field.id, slot: site.slot.index }
      if (!mutateLogicalFields(state, player, { emitEvents: false }).grow(target, amount ?? BASE_SOW_AMOUNT.grain).ok) return false
      player.resources.grain -= 1
      return true
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const H065_Scarecrow = defineMinorCard({
  meta: {
    id: "H065_Scarecrow",
    name: "Scarecrow",
    deck: "H",
    number: 65,
    category: "CROP_PROVIDER",
    desc: ["Each time you take an unconditional __Sow__ action, you can pay 1 <WOOD> to sow <GRAIN> twice in exactly one empty <FIELD>."],
    cost: {},
    prerequisite: "1 empty Field",
    implemented: true,
  },
  impl: cardImpl,
})

export const H065_Scarecrow_impl = H065_Scarecrow.impl
