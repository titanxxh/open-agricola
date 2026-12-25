import { defineOccupationCard } from '../card-source'
import { availableWorkers } from '../../domain/player'
import { bonusVpLeaf } from '../helpers/pay-gain-node'

const CARD_ID = 'F134_Convict24601'

export const F134_Convict24601 = defineOccupationCard({
  meta: {
    id: "F134_Convict24601",
    name: "Convict #24601",
    deck: "F",
    number: 134,
    category: "POINTS_PROVIDER",
    desc: ["When you play this card, you immediately get 2 <SCORE> for each Round left to play, including this one. From next Round on, 1 of your People cannot take any actions."],
    cost: {},
    extraVp: true,
    players: "3+",
    implemented: true,
  },
  impl: {
    effect: {
      id: CARD_ID,
      onBuy: state => bonusVpLeaf(CARD_ID, 2 * (15 - state.round)),
      onEndPreparation: (state, player) => {
        const people = availableWorkers(state, player).filter(w => w.isActive && !w.supplyUse)
        const held = people.find(w => !player.sickWorkerIds?.includes(w.id)) ?? people[0]
        if (held)
          return {
            type: 'leaf',
            actionId: 'special-effect',
            sourceCard: CARD_ID,
            params: { kind: 'set-extra-data', key: 'heldWorkerIds', value: [held.id] },
          }
      },
    },
  },
})
