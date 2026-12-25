import { defineOccupationCard } from '../card-source'
import { getStableCountForCards } from '../../domain/stables'
import { getLogicalFields } from '../helpers/card-field'
import { gainLeaf } from '../helpers/pay-gain-node'

const CARD_ID = 'G158_ProjectServant'

export const G158_ProjectServant = defineOccupationCard({
  meta: {
    id: "G158_ProjectServant",
    name: "Project Servant",
    deck: "G",
    number: 158,
    category: "FOOD_PROVIDER",
    desc: ["At the end of the Work Phase of Rounds 7/9/11/13, if you then have at least 1 <STABLE>/1 Pasture/2 planted <FIELD>/a Stone House on your Farm, you get 3 <FOOD>."],
    cost: {},
    players: "4+",
    implemented: true,
  },
  impl: {
    effect: {
      id: CARD_ID,
      onAllWorkersPlaced: ({ round }, player) => {
        if (
          (round === 7 && getStableCountForCards(player)) ||
          (round === 9 && player.pastures.length) ||
          (round === 11 && getLogicalFields(player).filter(f => f.stacks.length).length >= 2) ||
          (round === 13 && player.houseType === 'stone')
        )
          return gainLeaf(CARD_ID, { food: 3 })
      },
    },
  },
})
