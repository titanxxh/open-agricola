import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { canPlaceWorkerOnSpace } from '../../actions/helpers/placement-availability'
import { hasInactiveWorkerInSupply, workersAvailable } from '../../domain/player'
import { getStoredResource } from '../helpers/card-storage'
import { readCardExtraData } from '../helpers/card-state'
import type { ActionFlow } from '../../contract/types'

const CARD_ID = 'H023_HouseBoat'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: () => ({ type: 'leaf', sourceCard: CARD_ID, actionId: 'store-on-card', params: { wood: 2 } }),
    extraTurnBeforeWorkers: true,
    contributeExtraTurn: (s, p, ctx) => {
      if (!hasInactiveWorkerInSupply(p) || getStoredResource(p, CARD_ID, 'wood') < 1 ||
          readCardExtraData(p, CARD_ID, 'declined') === s.round) return
      const target = s.actionSpaces.find(space => space.id === 'fishing')
      if (!target || target.takenBy.length || !canPlaceWorkerOnSpace(s, p, target, {
        actionHooks: ctx?.actionHooks, ignoreWorkerAvailability: true,
      })) return
      const use: ActionFlow = {
        type: 'seq', choiceLabelKey: 'ui.interactionUseAbility', children: [
          { type: 'leaf', sourceCard: CARD_ID, actionId: 'consume-card-counter', params: { counter: 'wood', amount: 1 } },
          {
            type: 'leaf', actionId: 'place-farmer', sourceCard: CARD_ID,
            actionContext: { trueAction: false, constraints: ['fishing'], workerSource: { kind: 'supply', disposition: 'return-to-supply' } },
          },
        ],
      }
      if (workersAvailable(s, p)) return use
      return {
        type: 'xor', sourceCard: CARD_ID, children: [use, {
          type: 'leaf', actionId: 'special-effect', sourceCard: CARD_ID, choiceLabelKey: 'ui.interactionDecline',
          params: { kind: 'set-extra-data', key: 'declined', value: s.round },
        }],
      }
    },
  },
} satisfies CardImpl

export const H023_HouseBoat = defineMinorCard({
  meta: {
    id: "H023_HouseBoat",
    name: "House Boat",
    deck: "H",
    number: 23,
    category: "ACTIONS_BOOSTER",
    desc: ["Place 2 <WOOD> on this card. On your Turn, you can return 1 <WOOD> from this card to place a Person from your supply on the unoccupied __Fishing__ accumulation space."],
    cost: { wood: 2 },
    vp: 1,
    implemented: true,
  },
  presentation: { counters: ['wood'] },
  impl: cardImpl,
})

export const H023_HouseBoat_impl = H023_HouseBoat.impl
