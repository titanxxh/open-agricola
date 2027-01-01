import { defineMinorCard } from '../card-source'
import { getAnimalTypesBredOnlyFor } from '../../actions/effects/breed'
import type { AnimalKey } from '../../contract/animals'
import type { ActionFlow } from '../../contract/types'
import { readCardExtraData } from '../helpers/card-state'
import { getWateredStables } from '../helpers/watered-stables'
import type { CardImpl } from '../registry'

const CARD_ID = 'W060_BreedingStable'
const CHOICE = 'bredAnimal'

const record = (round: number, animal: AnimalKey | null, choiceLabelKey: string): ActionFlow => ({
  type: 'leaf', actionId: 'special-effect', sourceCard: CARD_ID,
  params: { kind: 'set-extra-data', key: CHOICE, value: { round, animal } },
  choiceLabelKey,
})

const cardImpl = {
  listeners: [{
    id: 'W060-breeding-stable-choice',
    cardIds: [CARD_ID],
    actions: ['breed'],
    phases: ['before'],
    mandatory: true,
    handler: ({ state, player, actionContext }) => {
      if (actionContext?.sourceCard !== 'harvest') return
      const types = getAnimalTypesBredOnlyFor(state, player, CARD_ID, { sourceCard: 'harvest' })
      if (types.length === 0) return
      return {
        sourceCard: CARD_ID,
        flow: {
          type: 'xor',
          children: [
            ...types.map(animal => record(state.round, animal, `resources.${animal}`)),
            record(state.round, null, 'ui.interactionDecline'),
          ],
        },
      }
    },
  }],
  effect: {
    id: CARD_ID,
    computeBreedingPlaces: (state, player, { sourceCard }) => {
      if (sourceCard !== 'harvest') return []
      const choice = readCardExtraData<{ round: number; animal: AnimalKey | null }>(player, CARD_ID, CHOICE)
      const animalTypes = choice?.round === state.round ? { animalTypes: choice.animal ? [choice.animal] : [] } : {}
      return getWateredStables(player).map(place => ({ ...place, ...animalTypes, parentsNeeded: 1, oneBirthFor: CARD_ID }))
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W060_BreedingStable = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Breeding Stable",
    deck: "W",
    number: 60,
    category: "LIVESTOCK_PROVIDER",
    desc: ["In the Breeding Phase of each Harvest, if you have at least 1 <STABLE> with access to water, you can breed 1 Animal in one of those <STABLE> (even if you have only one of that Animal)."],
    cost: { wood: 1, clay: 1 },
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W060_BreedingStable_impl = W060_BreedingStable.impl
