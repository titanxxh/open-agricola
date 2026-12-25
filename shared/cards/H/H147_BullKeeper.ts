import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import { payGainFlow } from '../helpers/pay-gain-node'
import { sumSelectedScoringReserve } from '../../domain/scoring-reserve'

const CARD_ID = 'H147_BullKeeper'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: (_s, p) => p.resources.food > 0 ? payGainFlow({ cardId: CARD_ID, cost: { food: 1 }, gain: { cattle: 1 } }) : undefined,
    onComputeAnimalZones: (_p, zones) => {
      zones.push({ id: 'card:' + CARD_ID, zoneType: 'card', cardId: CARD_ID, capacity: 1, allowedAnimalType: 'cattle' })
    },
    onBeforeEndGame: (_s, p) => {
      if (p.resources.cattle <= (sumSelectedScoringReserve(p).cattle ?? 0)) return
      return payGainFlow({ cardId: CARD_ID, cost: { cattle: 1 }, gain: { score: 1 } })
    },
  },
} satisfies CardImpl

export const H147_BullKeeper = defineOccupationCard({
  meta: {
    id: "H147_BullKeeper",
    name: "Bull Keeper",
    deck: "H",
    number: 147,
    category: "LIVESTOCK_PROVIDER",
    desc: ["You can immediately buy 1 <CATTLE> for 1 <FOOD>. This card provides room for 1 <CATTLE>. At the start of scoring, you can exchange exactly 1 <CATTLE> for 1 <SCORE>."],
    cost: {},
    extraVp: true,
    players: "3+",
    animalHolder: true,
    implemented: true,
  },
  presentation: { counters: ['bonusVp'] },
  impl: cardImpl,
})

export const H147_BullKeeper_impl = H147_BullKeeper.impl
