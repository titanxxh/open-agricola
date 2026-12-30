import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { registerAdHocAction } from '../../actions/helpers/ad-hoc-action-registry'
import { positionKey } from '../../domain/farm'
import { addFarmyardSpaceState } from '../../domain/farm-operations'
import { countUnusedFarmyardSpaces, getUsableFarmyardTilePositions } from '../../domain/farmyard-usage'
import { rollAndCacheCardPick } from '../helpers/card-random'
import type { PlayerState } from '../../contract/types'

const CARD_ID = 'H032_ParkBench'

const PLACE_ACTION_ID = 'card_' + CARD_ID + '_place'

const benchSpaces = (player: PlayerState) =>
  getUsableFarmyardTilePositions(player, { allowNonFieldCrops: true }).map(positionKey)

registerAdHocAction({
  id: PLACE_ACTION_ID,
  nameKey: 'ui.interactionUseAbility',
  descriptionKey: 'ui.interactionUseAbility',
  roundAvailable: 1,
  gainPerRound: {},
  canBeExecutedByPlayer: (_, player) => benchSpaces(player).length > 0,
  execute: ({ state, player, eventSink, reportProtectedObservation }) => {
    const spaceKey = rollAndCacheCardPick(state, player, CARD_ID, 'space', benchSpaces(player), reportProtectedObservation)
    return { type: 'ok', farmOperations: [addFarmyardSpaceState(player, {
      spaceKey, sourceCardId: CARD_ID, kind: 'blocked-farmyard-space', resources: { wood: 1 }, blocksPlacement: true,
    }, eventSink)] }
  },
})

const cardImpl = {
  prerequisiteCheck: player => countUnusedFarmyardSpaces(player) >= 8,
  effect: {
    id: CARD_ID,
    onBuy: () => ({ type: 'leaf', actionId: PLACE_ACTION_ID, sourceCard: CARD_ID }),
  },
} satisfies CardImpl

export const H032_ParkBench = defineMinorCard({
  meta: {
    id: "H032_ParkBench",
    name: "Park Bench",
    deck: "H",
    number: 32,
    category: "POINTS_PROVIDER",
    desc: ["Randomly select a Farmyard space and place 1 <WOOD> from the general supply on it. It counts as used and can no longer be used for any other purpose."],
    cost: { wood: 1 },
    vp: 2,
    prerequisite: "8 unused Farmyard spaces",
    implemented: true,
  },
  impl: cardImpl,
})
