import { createEventQuery } from '../../events/query'
import type { ActionFlow } from '../../contract/types'
import { readCardExtraData } from '../helpers/card-state'
import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import { animalKeysForState } from '../../contract/animals'
import { gainLeaf, payGainActionFlow } from '../helpers/pay-gain-node'

const CARD_ID = 'G147_AnimalNurse'

const cardImpl = {
  listeners: [{
    id: CARD_ID + '-birth', cardIds: [CARD_ID], actions: ['breed'], scope: 'opponent', phases: ['immediatelyAfter'], mandatory: true,
    handler: ({ state, ownerPlayer, ownActionEvents, actionEvents }) => {
      const birth = createEventQuery(ownActionEvents ?? actionEvents ?? []).find('farm.animalBred', e => e.source === 'harvest')
      if (!ownerPlayer || birth?.type !== 'farm.animalBred') return
      const children = animalKeysForState(state).filter(a => birth.animals[a]).map((key): ActionFlow => ({
        type: 'leaf', sourceCard: CARD_ID, targetPlayerId: ownerPlayer.id, actionId: 'special-effect',
        params: { kind: 'set-extra-data', key, value: state.round },
      }))
      if (children.length) return { sourceCard: CARD_ID, flow: { type: 'seq', children } }
    },
  }],
  effect: {
    id: CARD_ID,
    onEndHarvest: (s, p) => {
      const children: ActionFlow[] = animalKeysForState(s).filter(a => readCardExtraData(p, CARD_ID, a) === s.round)
        .flatMap<ActionFlow>(key => {
          const gain = { [key]: 1 }
          if (p.resources[key]) return [gainLeaf(CARD_ID, gain)]
          return p.resources.food < 2 ? [] : [payGainActionFlow({ cardId: CARD_ID, gain, cost: { food: 2 } })]
        })
      if (children.length) return children.length === 1 ? { ...children[0]!, optional: true } : { type: 'xor', optional: true, children }
    },
  },
} satisfies CardImpl

export const G147_AnimalNurse = defineOccupationCard({
  meta: {
    id: "G147_AnimalNurse",
    name: "Animal Nurse",
    deck: "G",
    number: 147,
    category: "LIVESTOCK_PROVIDER",
    desc: ["After each Breeding Phase, you can pay 2 <FOOD> to get 1 Animal of a type that another player has just bred. If you already have that type, you do not have to pay the <FOOD>."],
    cost: {},
    players: "3+",
    implemented: true,
  },
  impl: cardImpl,
})

export const G147_AnimalNurse_impl = G147_AnimalNurse.impl
