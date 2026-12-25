import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import { readCardExtraData } from '../helpers/card-state'
import { jumpLeaf } from '../helpers/jump-leaf'
import { payGainFlow } from '../helpers/pay-gain-node'
import { computeAllowedPlacementSpaces } from '../../actions/helpers/placement-availability'

const CARD_ID = 'G129_Drunkard'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onRoundStart: (s, p) => p.resources.food ? payGainFlow({ cardId: CARD_ID, cost: { food: 1 }, followUp: [{
      type: 'leaf', actionId: 'special-effect', sourceCard: CARD_ID, params: { kind: 'set-extra-data', key: 'paid', value: s.round },
    }] }) : undefined,
    onAllWorkersPlaced: (s, p, context) => {
      if (readCardExtraData(p, CARD_ID, 'paid') !== s.round) return
      const workers = s.actionSpaces.find(a => a.id === 'grain-seeds')?.takenBy.filter(w => w.playerId === p.id)
      if (!workers?.length) return
      const allowed = computeAllowedPlacementSpaces(s, p, {
        actionHooks: context?.actionHooks, ignoreWorkerAvailability: true, actionSpaceUse: { newPlacement: false },
      })
      const options = workers.flatMap(w => allowed.filter(t => !t.allowOccupied).map(t => ({
        ...jumpLeaf({ sourceCard: CARD_ID, workerId: w.workerId, targetSpaceId: t.spaceId }),
        choiceLabelKey: s.actionSpaces.find(a => a.id === t.spaceId)!.nameKey,
      })))
      if (options.length) return options.length === 1 ? { ...options[0]!, optional: true } : { type: 'xor', optional: true, children: options }
    },
  },
} satisfies CardImpl

export const G129_Drunkard = defineOccupationCard({
  meta: {
    id: "G129_Drunkard",
    name: "Drunkard",
    deck: "G",
    number: 129,
    category: "ACTIONS_BOOSTER",
    desc: ["At the start of each Round, you can pay 1 <FOOD>. If you do, at the end of that Round's Work Phase, you can use an unoccupied action space with your Person from __Grain Seeds__."],
    cost: {},
    players: "3+",
    implemented: true,
  },
  impl: cardImpl,
})

export const G129_Drunkard_impl = G129_Drunkard.impl
