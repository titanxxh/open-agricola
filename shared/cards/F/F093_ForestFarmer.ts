import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import { readCardExtraData } from '../helpers/card-state'
import { payGainActionFlow } from '../helpers/pay-gain-node'
import { jumpLeaf } from '../helpers/jump-leaf'
import { canPlaceWorkerOnSpace, computeAllowedPlacementSpaces } from '../../actions/helpers/placement-availability'

const CARD_ID = 'F093_ForestFarmer'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: () => ({
      type: 'leaf',
      actionId: 'special-effect',
      sourceCard: CARD_ID,
      params: { kind: 'set-counter', key: 'uses', value: 3 },
    }),
    onAllWorkersPlaced: (state, player, context) => {
      if (
        (player.cardStates[CARD_ID]?.counters?.uses ?? 0) <= 0 ||
        readCardExtraData(player, CARD_ID, 'usedRound') === state.round
      )
        return
      const workers = state.actionSpaces
        .filter((space) => ['farmland', 'cultivation'].includes(space.id))
        .flatMap((space) => space.takenBy.filter((worker) => worker.playerId === player.id))
      const check = {
        actionHooks: context?.actionHooks,
        ignoreWorkerAvailability: true,
        actionSpaceUse: { newPlacement: false },
      }
      const targets = computeAllowedPlacementSpaces(state, player, check).filter((target) => {
        const space = state.actionSpaces.find((s) => s.id === target.spaceId)
        return !target.allowOccupied && !!space && canPlaceWorkerOnSpace(state, player, space, { ...check, reserve: { wood: 1 } })
      })
      if (!workers.length || !targets.length) return
      const choices = workers.flatMap((worker) =>
          targets.map((target) =>
            payGainActionFlow({
              cardId: CARD_ID,
              choiceLabelKey: state.actionSpaces.find(s => s.id === target.spaceId)!.nameKey,
              cost: { wood: 1 },
              followUp: [
                {
                  type: 'leaf',
                  actionId: 'special-effect',
                  sourceCard: CARD_ID,
                  params: { kind: 'increment-counter', key: 'uses', amount: -1 },
                },
                {
                  type: 'leaf',
                  actionId: 'special-effect',
                  sourceCard: CARD_ID,
                  params: { kind: 'set-extra-data', key: 'usedRound', value: state.round },
                },
                jumpLeaf({
                  sourceCard: CARD_ID,
                  workerId: worker.workerId,
                  targetSpaceId: target.spaceId,
                }),
              ],
            }),
          ),
        )
      return choices.length === 1 ? { ...choices[0]!, optional: true } : { type: 'xor', optional: true, children: choices }
    },
  },
} satisfies CardImpl

export const F093_ForestFarmer = defineOccupationCard({
  meta: {
    id: "F093_ForestFarmer",
    name: "Forest Farmer",
    deck: "F",
    number: 93,
    category: "ACTIONS_BOOSTER",
    desc: ["At the end of each of at most 3 Work Phases, you can pay 1 <WOOD> to use an unoccupied action space with your Person on the __Farmland__ or __Cultivation__ action space."],
    cost: {},
    players: "1+",
    implemented: true,
  },
  presentation: { counters: ['uses'] },
  impl: cardImpl,
})

export const F093_ForestFarmer_impl = F093_ForestFarmer.impl
