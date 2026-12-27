import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import type { BoardMarker } from '../../contract/card-state'
import type { Resource } from '../../contract/types'
import { harvestRounds } from '../../contract/state-constants'
import { registerAdHocAction } from '../../actions/helpers/ad-hoc-action-registry'
import { BOARD_MARKERS_KEY, getBoardMarkers, writeCardExtraData } from '../helpers/card-state'
import { gainLeaf, payGainActionFlow } from '../helpers/pay-gain-node'

const CARD_ID = 'H082_WorkOnDemand'
const PLACE = 'card_H082_WorkOnDemand_place'
const BUILDING_RESOURCES = ['wood', 'clay', 'reed', 'stone'] as const

const isOn = (round: number) => ({ anchor }: BoardMarker) => anchor.kind === 'harvest' && anchor.round === round

registerAdHocAction({
  id: PLACE,
  nameKey: 'ui.phases.harvest',
  descriptionKey: 'ui.phases.harvest',
  roundAvailable: 1,
  gainPerRound: {},
  canBeExecutedByPlayer: () => true,
  execute: ({ player, params }) => {
    writeCardExtraData(player, CARD_ID, BOARD_MARKERS_KEY, [
      ...getBoardMarkers(player, CARD_ID),
      { anchor: { kind: 'harvest', round: params?.round }, resources: { [params?.resource as keyof Resource]: 1 } },
    ])
    return { type: 'ok' }
  },
})

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: (state, player) => {
      const present = BUILDING_RESOURCES.filter(resource => player.resources[resource] > 0)
      const rounds = harvestRounds.filter(round =>
        round > state.round || (round === state.round && ['preparation', 'work', 'returning-home'].includes(state.roundPhase)))
      if (!present.length || !rounds.length) return
      return {
        type: 'seq',
        children: rounds.map(round => ({
          type: 'xor', optional: true,
          children: present.map(resource => payGainActionFlow({
            cardId: CARD_ID,
            cost: { [resource]: 1 },
            choiceLabelKey: 'ui.round',
            choiceLabelParams: { round },
            followUp: [{ type: 'leaf', actionId: PLACE, sourceCard: CARD_ID, params: { round, resource } }],
          })),
        })),
      }
    },
    onStartHarvest: (state, player) => {
      const markers = getBoardMarkers(player, CARD_ID)
      const placed = markers.find(isOn(state.round))
      const resource = BUILDING_RESOURCES.find(key => placed?.resources[key])
      if (!resource) return
      return {
        type: 'seq',
        children: [
          {
            type: 'leaf', actionId: 'special-effect', sourceCard: CARD_ID,
            params: { kind: 'set-extra-data', key: BOARD_MARKERS_KEY, value: markers.filter(marker => !isOn(state.round)(marker)) },
          },
          gainLeaf(CARD_ID, { [resource]: 2 }),
        ],
      }
    },
  },
} satisfies CardImpl

export const H082_WorkOnDemand = defineMinorCard({
  meta: {
    id: "H082_WorkOnDemand",
    name: "Work on Demand",
    deck: "H",
    number: 82,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Immediately place up to 1 Building Resource from your supply on each Harvest symbol on the game board. At the start of these Harvests, you get 2 Resources of that type."],
    cost: {},
    implemented: true,
  },
  presentation: { boardMarkers: true },
  impl: cardImpl,
})
