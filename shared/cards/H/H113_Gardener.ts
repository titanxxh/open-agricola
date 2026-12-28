import { defineOccupationCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import type { ActionFlow, GameState, PlayerState } from '../../contract/types'
import { registerHarvestSupplySubstitution } from '../../actions/helpers/harvest-count-registry'
import { readCardExtraData } from '../helpers/card-state'
import { isHarvestReap } from '../../actions/helpers/reap-listener'
import { plannedReapCrops } from '../../actions/effects/reap'
import { positionKey } from '../../domain/farm'
import type { CardImpl } from '../registry'

const CARD_ID = 'H113_Gardener'
const SELECTED_KEY = 'selectedPositions'

const selectedKeys = (player: PlayerState) => readCardExtraData<string[]>(player, CARD_ID, SELECTED_KEY) ?? []

registerHarvestSupplySubstitution(CARD_ID, ({ player, logicalField, crop }) => {
  if (crop !== 'vegetable' || !player.occupationPlayed.includes(CARD_ID)) return false
  const selected = new Set(selectedKeys(player))
  return logicalField.slots.some(slot => selected.has(positionKey(slot.tile)))
})

const vegetableTiles = (state: GameState, player: PlayerState) => {
  const offered = new Set<string>()
  return plannedReapCrops(state, player).flatMap(({ logicalField: field, slot, crop }) => {
    if (crop !== 'vegetable' || offered.has(field.id)) return []
    offered.add(field.id)
    return [field.kind === 'farmyard'
      ? { row: field.row, col: field.col }
      : { ...slot.tile, sourceCard: field.sourceCard, groupKey: field.groupKey, cardFieldSlot: slot.index }]
  })
}

const choiceFlow = (state: GameState, player: PlayerState): ActionFlow | undefined => {
  const tiles = vegetableTiles(state, player)
  if (tiles.length === 0) return undefined
  return { type: 'seq', optional: true, children: [{
    type: 'leaf', actionId: 'selection', sourceCard: CARD_ID,
    actionContext: { selectionKind: 'farm-position', selectableTiles: tiles, minSelections: 1, maxSelections: tiles.length },
  }] }
}

const clearFlow = (player: PlayerState): ActionFlow | undefined => selectedKeys(player).length > 0
  ? { type: 'leaf', actionId: 'special-effect', sourceCard: CARD_ID, params: { kind: 'set-extra-data', key: SELECTED_KEY, value: [] } }
  : undefined

const beforeReap: CardListenerRegistration = {
  id: CARD_ID + '-before-reap',
  cardIds: [CARD_ID],
  actions: ['reap'],
  phases: ['before'],
  mandatory: true,
  handler: ({ state, player }) => {
    const flow = choiceFlow(state, player)
    if (flow) return { flow, sourceCard: CARD_ID }
  },
}

const afterReap: CardListenerRegistration = {
  id: CARD_ID + '-after-reap',
  cardIds: [CARD_ID],
  actions: ['reap'],
  phases: ['after'],
  mandatory: true,
  handler: context => {
    const flow = isHarvestReap(context) ? undefined : clearFlow(context.player)
    if (flow) return { flow, sourceCard: CARD_ID }
  },
}

const cardImpl = {
  listeners: [beforeReap, afterReap],
  effect: {
    id: CARD_ID,
    onHarvestFieldPhase: (state, player) => choiceFlow(state, player),
    onEndHarvestFieldPhase: (_state, player) => clearFlow(player),
  },
} satisfies CardImpl

export const H113_Gardener = defineOccupationCard({
  meta: {
    id: "H113_Gardener",
    name: "Gardener",
    deck: "H",
    number: 113,
    category: "CROP_PROVIDER",
    desc: ["Each time you harvest <VEGETABLE> from your <FIELD>, you can take the <VEGETABLE> from the general supply instead. (If you do, the <VEGETABLE> remain on your <FIELD>.)"],
    cost: {},
    players: "1+",
    implemented: true,
  },
  impl: cardImpl,
})

export const H113_Gardener_impl = H113_Gardener.impl
