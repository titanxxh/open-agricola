import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import { animalKeysForState } from '../../contract/animals'
import { readCardExtraData } from '../helpers/card-state'
import { gainLeaf, payGainActionFlow } from '../helpers/pay-gain-node'
import { canBreedAnimals } from '../../actions/effects/breed'

const CARD_ID = 'F165_LivestockKeeper'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: (_state, player) =>
      gainLeaf(CARD_ID, player.resources.boar > 0 ? { cattle: 1 } : { boar: 1 }),
    computeBreedOffspringCount: (state, player, animal, current, context) =>
      context.sourceCard === 'harvest' &&
      readCardExtraData(player, CARD_ID, 'usedRound') === state.round &&
      readCardExtraData(player, CARD_ID, 'animal') === animal
        ? current + 1
        : undefined,
  },
  listeners: [
    {
      id: CARD_ID + '-offspring',
      cardIds: [CARD_ID],
      actions: ['breed'],
      phases: ['before'],
      handler: ({ state, player, actionContext }) => {
        if (
          actionContext?.sourceCard !== 'harvest' ||
          readCardExtraData(player, CARD_ID, 'usedRound') === state.round
        )
          return
        const eligible = animalKeysForState(state).filter(
          animal => canBreedAnimals(state, player, { sourceCard: 'harvest', animalTypes: [animal] }),
        )
        if (player.resources.food <= 0 || !eligible.length) return
        const children = eligible.map((animal) =>
              payGainActionFlow({
                cardId: CARD_ID,
                cost: { food: 1 },
                choiceLabelKey: `resources.${animal}`,
                followUp: [
                  {
                    type: 'leaf',
                    actionId: 'special-effect',
                    sourceCard: CARD_ID,
                    params: { kind: 'set-extra-data', key: 'animal', value: animal },
                  },
                  {
                    type: 'leaf',
                    actionId: 'special-effect',
                    sourceCard: CARD_ID,
                    params: { kind: 'set-extra-data', key: 'usedRound', value: state.round },
                  },
                ],
              }),
        )
        return {
          sourceCard: CARD_ID,
          flow: children.length === 1 ? { ...children[0]!, optional: true } : { type: 'xor', optional: true, children },
        }
      },
    },
  ],
} satisfies CardImpl

export const F165_LivestockKeeper = defineOccupationCard({
  meta: {
    id: "F165_LivestockKeeper",
    name: "Livestock Keeper",
    deck: "F",
    number: 165,
    category: "LIVESTOCK_PROVIDER",
    desc: ["You immediately get 1 <PIG> or, if you already have one, 1 <CATTLE>. In each Breeding Phase, you can pay exactly 1 <FOOD> to breed one type of Animal twice."],
    cost: {},
    players: "4+",
    implemented: true,
  },
  impl: cardImpl,
})

export const F165_LivestockKeeper_impl = F165_LivestockKeeper.impl
