import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import { harvestRounds } from '../../contract/state-constants'
import { readCardExtraData } from '../helpers/card-state'
import type { GameState } from '../../contract/types'

const CARD_ID = 'G086_Paleontologist'

const room = (s: GameState) => harvestRounds.filter(round =>
  round > s.round || (round === s.round && ['preparation', 'work', 'returning-home'].includes(s.roundPhase))).length * 2

const cardImpl = {
  effect: {
    id: CARD_ID,
    onComputeAnimalZones: (_, zones, state) => {
      const capacity = room(state)
      if (capacity) zones.push({ id: 'card:' + CARD_ID, zoneType: 'card', cardId: CARD_ID, capacity, allowedAnimalType: null })
    },
    onStartHarvest: (s, p) => {
      const counts = readCardExtraData<Record<string, number>>(p, CARD_ID, 'animalCounts') ?? {}
      if (Object.values(counts).reduce((sum, n) => sum + n, 0) <= room(s)) return
      return { type: 'leaf', actionId: 'reorganize', sourceCard: CARD_ID }
    },
  },
} satisfies CardImpl

export const G086_Paleontologist = defineOccupationCard({
  meta: {
    id: "G086_Paleontologist",
    name: "Paleontologist",
    deck: "G",
    number: 86,
    category: "FARM_PLANNER",
    desc: ["For each complete Harvest left to play, this card can hold 2 Animals of any types. (For this effect, consider only the preprinted Harvests.)"],
    cost: {},
    players: "1+",
    animalHolder: true,
    implemented: true,
  },
  impl: cardImpl,
})

export const G086_Paleontologist_impl = G086_Paleontologist.impl
