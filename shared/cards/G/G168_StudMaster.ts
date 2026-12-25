import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import { animalKeysForState } from '../../contract/animals'
import { gainLeaf } from '../helpers/pay-gain-node'

const CARD_ID = 'G168_StudMaster'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: (state, player) => {
      const owned = animalKeysForState(state).filter(key => (player.resources[key] ?? 0) > 0)
      if (owned.length) return gainLeaf(CARD_ID, Object.fromEntries(owned.map(key => [key, 1])))
    },
  },
} satisfies CardImpl

export const G168_StudMaster = defineOccupationCard({
  meta: {
    id: "G168_StudMaster",
    name: "Stud Master",
    deck: "G",
    number: 168,
    category: "LIVESTOCK_PROVIDER",
    desc: ["When you play this card, you get 1 Animal of each type that you already have."],
    cost: {},
    players: "4+",
    implemented: true,
  },
  impl: cardImpl,
})

export const G168_StudMaster_impl = G168_StudMaster.impl
