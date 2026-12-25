import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import type { ActionFlow, FarmTilePosition, GameState, PlayerState } from '../../contract/types'
import type { ActionHookRegistry } from '../../actions/hooks'
import { isActionDoableInFlowContext } from '../../actions/flow'
import { getActionDefinition } from '../../actions/index'
import { registerSelectionEffect, registerSelectionValidator } from '../../actions/helpers/selection-effect-registry'
import { createSyntheticActionSpace } from '../../domain/space'
import { positionKey } from '../../domain/farm'

const CARD_ID = 'G003_Paddocks'
const CHOOSE_PASTURE = `${CARD_ID}-choose-pasture`

const fenceContext = (tiles: FarmTilePosition[]) => ({
  trueAction: false,
  fencePolicy: {
    allowedSegmentTypes: ['fence'], segmentBounds: { total: { min: 1, max: 4 } },
    allowedNewRegionTiles: tiles, costPolicy: { fence: { wood: 0 } },
  },
})

const divisiblePastures = (state: GameState, player: PlayerState, actionHooks?: ActionHookRegistry): FarmTilePosition[][] => {
  const action = getActionDefinition('fence')!
  return player.pastures.map(pasture => pasture.tiles.map(({ row, col }) => ({ row, col })))
    .filter(tiles => tiles.length > 1 && isActionDoableInFlowContext({
      state, player, actionHooks, sourceCard: CARD_ID, space: createSyntheticActionSpace(CARD_ID),
      actionId: action.id, action, actionContext: fenceContext(tiles), resolveAction: getActionDefinition,
    }))
}

const fenceFlow = (tiles: FarmTilePosition[], optional: boolean): ActionFlow => ({
  type: 'leaf', actionId: 'fence', optional, sourceCard: CARD_ID, actionContext: fenceContext(tiles),
})

registerSelectionValidator(CHOOSE_PASTURE, ({ player, positions }) => {
  if (positions.length !== 1 || !player.pastures.some(({ tiles }) => tiles.length > 1 && tiles.some(tile => positionKey(tile) === positions[0]))) return 'log.actionNotAvailable'
})
registerSelectionEffect(CHOOSE_PASTURE, ({ player, positions }) => {
  const pasture = player.pastures.find(({ tiles }) => tiles.some(tile => positionKey(tile) === positions[0]))
  return pasture && fenceFlow(pasture.tiles.map(({ row, col }) => ({ row, col })), false)
})

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: (state, player, _payment, context) => {
      const pastures = divisiblePastures(state, player, context?.actionHooks)
      if (pastures.length <= 1) return pastures[0] && fenceFlow(pastures[0], true)
      return {
        type: 'leaf', actionId: 'selection', optional: true, sourceCard: CARD_ID,
        actionContext: { selectionKind: 'farm-position', selectionEffect: CHOOSE_PASTURE, minSelections: 1, maxSelections: 1, selectableTiles: pastures.flat() },
      }
    },
  },
} satisfies CardImpl

export const G003_Paddocks = defineMinorCard({
  meta: {
    id: "G003_Paddocks",
    name: "Paddocks",
    deck: "G",
    number: 3,
    category: "FARM_PLANNER",
    desc: ["Immediately build up to 4 <FENCE> at no cost within an existing Pasture."],
    cost: {},
    passing: true,
    implemented: true,
  },
  impl: cardImpl,
})
