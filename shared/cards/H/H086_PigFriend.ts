import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import type { PlayerState } from '../../contract/types'
import { registerHarvestCountModifier } from '../../actions/helpers/harvest-count-registry'
import { buildCardAnimalZoneId, buildFarmyardCardAnimalZone, computeAnimalZones } from '../../domain/animal-zones'
import { getLogicalFields, type LogicalField } from '../helpers/card-field'
import { gainLeaf } from '../helpers/pay-gain-node'

const CARD_ID = 'H086_PigFriend'

const zoneOf = (field: LogicalField) => {
  const grain = field.stacks.reduce((sum, stack) => sum + (stack.kind === 'grain' ? stack.remaining : 0), 0)
  if (!grain) return []
  const capacity = Math.min(grain, 3) + 1
  return [field.kind === 'farmyard'
    ? buildFarmyardCardAnimalZone(CARD_ID, { capacity, allowedAnimalType: 'boar', farmPosition: { row: field.row, col: field.col } })
    : { ...buildFarmyardCardAnimalZone(CARD_ID, { capacity, allowedAnimalType: 'boar' }), id: buildCardAnimalZoneId(CARD_ID, field) }]
}
const holdsPigs = (player: PlayerState, state: Parameters<typeof computeAnimalZones>[1], field?: { row: number; col: number }) =>
  computeAnimalZones(player, state).some(zone => zone.cardId === CARD_ID && (zone.animalCount ?? 0) > 0
    && (!field || zone.id === buildCardAnimalZoneId(CARD_ID, field)))

registerHarvestCountModifier(CARD_ID, ({ state, player, field }) =>
  player.occupationPlayed?.includes(CARD_ID) && holdsPigs(player, state, field) ? { override: 0, sources: [CARD_ID] } : undefined)

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: () => gainLeaf(CARD_ID, { wood: 1, grain: 1 }),
    onComputeAnimalZones: (player, zones) => { zones.push(...getLogicalFields(player).flatMap(zoneOf)) },
    onStartHarvest: (state, player) =>
      holdsPigs(player, state) ? { type: 'leaf', actionId: 'reorganize', sourceCard: CARD_ID } : undefined,
  },
} satisfies CardImpl

export const H086_PigFriend = defineOccupationCard({
  meta: {
    id: "H086_PigFriend",
    name: "Pig Friend",
    deck: "H",
    number: 86,
    category: "FARM_PLANNER",
    desc: ["You immediately get 1 <WOOD> and 1 <GRAIN>. You can keep 2/3/4 <PIG> in each <FIELD> containing 1/2/3 <GRAIN>. You may not harvest <FIELD> that contain <PIG>."],
    cost: {},
    players: "1+",
    implemented: true,
  },
  impl: cardImpl,
})
