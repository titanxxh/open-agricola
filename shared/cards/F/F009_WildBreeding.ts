import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { canAccommodateAllAnimals } from '../../domain/animal-zones'
import type { ActionFlow } from '../../contract/types'
import { animalKeysForState } from '../../contract/animals'
import { evaluateWithGrantedResources } from '../helpers/reserved-resources'
import { createPartialTakeFromSpaceLeaf } from '../helpers/partial-take'

const CARD_ID = 'F009_WildBreeding'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: (state, player) => {
      const bred = state.actionSpaces.flatMap((space) => animalKeysForState(state)
        .filter((animal) => (space.gainPerRound[animal] ?? 0) > 0 && (space.resources[animal] ?? 0) >= 2)
        .map((animal) => ({ spaceId: space.id, animal })))
      if (!bred.length) return
      const add = bred.map(({ spaceId, animal }): ActionFlow => ({
        type: 'leaf',
        actionId: 'special-effect',
        sourceCard: CARD_ID,
        params: { kind: 'add-resource-to-space', spaceId, resource: animal, amount: 1 },
      }))
      const take = bred
        .filter(({ animal }) => evaluateWithGrantedResources(state, player, { [animal]: 1 },
          (nextState, nextPlayer) => canAccommodateAllAnimals(nextState, nextPlayer, [])))
        .map(({ spaceId, animal }) => createPartialTakeFromSpaceLeaf({
          sourceCard: CARD_ID, targetSpaceId: spaceId, resource: animal, includeEffectPreview: true,
        }))
      return {
        type: 'seq',
        children: take.length > 1 ? [...add, { type: 'xor', sourceCard: CARD_ID, children: take }] : [...add, ...take],
      }
    },
  },
} satisfies CardImpl

export const F009_WildBreeding = defineMinorCard({
  meta: {
    id: "F009_WildBreeding",
    name: "Wild Breeding",
    deck: "F",
    number: 9,
    category: "LIVESTOCK_PROVIDER",
    desc: ["Immediately add 1 matching Animal to each accumulation space with 2 or more Animals and take 1 of them if you can accommodate it."],
    cost: {},
    passing: true,
    implemented: true,
  },
  impl: cardImpl,
})

export const F009_WildBreeding_impl = F009_WildBreeding.impl
