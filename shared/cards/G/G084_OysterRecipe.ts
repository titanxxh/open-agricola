import { defineMinorCard } from '../card-source'
import { breedLeaf, canBreedAnimals } from '../../actions/effects/breed'
import { animalKeysForState } from '../../contract/animals'
import type { CardListenerRegistration } from '../card-listeners'
import type { CardImpl } from '../registry'

const CARD_ID = 'G084_OysterRecipe'
const listener: CardListenerRegistration = {
  id: 'G084-oyster-recipe-before-fishing',
  cardIds: [CARD_ID],
  phases: ['before'],
  actionSpaces: ['fishing'],
  handler: ({ state, player }) => {
    const animals = animalKeysForState(state)
      .filter(animal => canBreedAnimals(state, player, { sourceCard: CARD_ID, animalTypes: [animal] }))
    if (animals.length === 0) return
    return {
      flow: { type: 'xor', optional: true, children: animals.map(animal => breedLeaf(CARD_ID, [animal])) },
      sourceCard: CARD_ID,
    }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const G084_OysterRecipe = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Oyster Recipe",
    deck: "G",
    number: 84,
    category: "LIVESTOCK_PROVIDER",
    desc: ["Each time you use the __Fishing__ accumulation space, you can also breed one type of Animal on your Farm."],
    cost: {},
    prerequisite: "2 Occupations",
    occupationPrerequisites: { min: 2 },
  },
  impl: cardImpl,
})

export const G084_OysterRecipe_impl = G084_OysterRecipe.impl
