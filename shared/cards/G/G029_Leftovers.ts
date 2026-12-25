import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import type { FarmTilePosition, PlayerState } from '../../contract/types'
import { registerSelectionEffect, registerSelectionValidator } from '../../actions/helpers/selection-effect-registry'
import { positionKey } from '../../domain/farm'
import { addFarmyardSpaceState } from '../../domain/farm-operations'
import { getFarmyardSpaceStates } from '../../domain/farmyard-space-states'
import { payLeaf } from '../helpers/pay-gain-node'

const CARD_ID = 'G029_Leftovers'
const PLACE_FOOD = `${CARD_ID}-place-food`

const foodSpaces = (player: PlayerState) =>
  new Set(getFarmyardSpaceStates(player).filter(token => token.sourceCardId === CARD_ID).map(token => token.spaceKey))

const spacesWithoutFood = (player: PlayerState): FarmTilePosition[] => {
  const placed = foodSpaces(player)
  return player.pastures.filter(({ tiles }) => !tiles.some(tile => placed.has(positionKey(tile))))
    .flatMap(({ tiles }) => tiles.map(({ row, col }) => ({ row, col })))
}

registerSelectionValidator(PLACE_FOOD, ({ player, positions }) => {
  const allowed = new Set(spacesWithoutFood(player).map(positionKey))
  if (player.resources.food < 1 || positions.length !== 1 || !allowed.has(positions[0]!)) return 'log.actionNotAvailable'
})
registerSelectionEffect(PLACE_FOOD, ({ player, positions, eventSink }) => {
  addFarmyardSpaceState(player, {
    spaceKey: positions[0]!, sourceCardId: CARD_ID, kind: 'farmyard-goods-token', resources: { food: 1 },
  }, eventSink)
  return payLeaf({ cardId: CARD_ID, cost: { food: 1 } })
})

const cardImpl = {
  effect: {
    id: CARD_ID,
    onEndHarvestFeedingPhase: (_state, player) => {
      const selectableTiles = spacesWithoutFood(player)
      if (player.resources.food < 1 || !selectableTiles.length) return
      return {
        type: 'leaf', actionId: 'selection', optional: true, sourceCard: CARD_ID,
        actionContext: { selectionKind: 'farm-position', selectionEffect: PLACE_FOOD, minSelections: 1, maxSelections: 1, selectableTiles },
      }
    },
    computeBonusScore: (_state, player) => {
      const placed = foodSpaces(player)
      return player.pastures.flatMap(({ tiles }) => tiles).filter(tile => placed.has(positionKey(tile))).length
    },
  },
} satisfies CardImpl

export const G029_Leftovers = defineMinorCard({
  meta: {
    id: "G029_Leftovers",
    name: "Leftovers",
    deck: "G",
    number: 29,
    category: "POINTS_PROVIDER",
    desc: ["At the end of each Feeding Phase, you can place 1 <FOOD> from your supply in a Pasture without <FOOD>. During scoring, each such <FOOD> is worth 1 <SCORE>."],
    cost: {},
    extraVp: true,
    prerequisite: "3 Occupations",
    occupationPrerequisites: { min: 3 },
    implemented: true,
  },
  impl: cardImpl,
})
