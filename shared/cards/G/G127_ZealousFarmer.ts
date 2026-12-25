import { defineOccupationCard } from '../card-source'
import { Scoring } from '../../domain'
import { hasInactiveWorkerInSupply } from '../../domain/player'

const CARD_ID = 'G127_ZealousFarmer'

const keys = ['fields', 'pastures', 'grains', 'vegetables', 'sheeps', 'boars', 'cattles', 'stables']

export const G127_ZealousFarmer = defineOccupationCard({
  meta: {
    id: "G127_ZealousFarmer",
    name: "Zealous Farmer",
    deck: "G",
    number: 127,
    category: "FARM_PLANNER",
    desc: ["When you play this card, if you would score at least 3 of the maximum 4 <SCORE> in 4 scoring categories, you can immediately take a __Family Growth Even without Room__ action."],
    cost: {},
    players: "3+",
    implemented: true,
  },
  impl: {
    effect: {
      id: CARD_ID,
      onBuy: (state, player) => {
        const score = Scoring.computeAll(state).find(x => x.playerId === player.id)
        if (
          score &&
          score.categories.filter(c => keys.includes(c.key) && c.total >= 3).length >= 4 &&
          hasInactiveWorkerInSupply(player)
        )
          return {
            type: 'leaf',
            actionId: 'family-growth',
            actionContext: { skipRoomCheck: true },
            optional: true,
            sourceCard: CARD_ID,
          }
      },
    },
  },
})
