import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import type { GameState, PlayerState } from '../../contract/types'
import { dispatchableGuests } from '../../domain/guests'
import { availableWorkers } from '../../domain/player'
import { getWorkersHeldOnCard } from '../helpers/card-held-workers'
import { readCardExtraData } from '../helpers/card-state'
import { bonusVpLeaf } from '../helpers/pay-gain-node'

const CARD_ID = 'H029_Cockaigne'

const canStayHome = (_state: GameState, player: PlayerState): boolean => {
  const { grain, vegetable } = player.resources
  if (readCardExtraData<number>(player, CARD_ID, 'usedRound') !== undefined || grain < 1 || vegetable < 1) return false
  const { sheep, boar } = player.resources
  return sheep > 0 && boar > 0
}

const cardImpl = {
  listeners: [{
    id: CARD_ID + '-stay-home',
    cardIds: [CARD_ID],
    actionSpaces: 'all',
    phases: ['isDoable'],
    handler: ({ actionSpaceUse, player, state }) => {
      if (actionSpaceUse?.newPlacement && readCardExtraData<number>(player, CARD_ID, 'usedRound') === state.round) {
        return { doable: false }
      }
    },
  }],
  effect: {
    id: CARD_ID,
    stageEligibility: { onEndPreparation: canStayHome },
    onEndPreparation: (state, player) => {
      if (!canStayHome(state, player)) return
      const heldWorkerIds = [...availableWorkers(state, player), ...dispatchableGuests(state, player)].map(person => person.id)
      return {
        type: 'seq',
        optional: true,
        children: [
          { type: 'leaf', actionId: 'special-effect', sourceCard: CARD_ID, params: { kind: 'set-extra-data', key: 'usedRound', value: state.round } },
          { type: 'leaf', actionId: 'special-effect', sourceCard: CARD_ID, params: { kind: 'set-extra-data', key: 'heldWorkerIds', value: heldWorkerIds } },
          { type: 'leaf', actionId: 'special-effect', sourceCard: CARD_ID, params: { kind: 'consume-pending-extra-turns' } },
          bonusVpLeaf(CARD_ID, 8),
        ],
      }
    },
    getStatePresentation: player => ({ heldWorkerId: getWorkersHeldOnCard(player, CARD_ID)[0] }),
  },
} satisfies CardImpl

export const H029_Cockaigne = defineMinorCard({
  meta: {
    id: "H029_Cockaigne",
    name: "Cockaigne",
    deck: "H",
    number: 29,
    category: "POINTS_PROVIDER",
    desc: ["Once this game, when you have <GRAIN> and <VEGETABLE> in your supply and <SHEEP> and <PIG> on your Farm, you can skip a Work Phase to get 8 <SCORE>."],
    cost: {},
    extraVp: true,
    prerequisite: "At most 1 Occupation",
    occupationPrerequisites: { max: 1 },
    implemented: true,
  },
  presentation: { counters: ['bonusVp'] },
  impl: cardImpl,
})

export const H029_Cockaigne_impl = H029_Cockaigne.impl
