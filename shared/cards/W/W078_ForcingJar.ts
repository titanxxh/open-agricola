import { defineMinorCard } from '../card-source'
import { animalKeysForState } from '../../contract/animals'
import type { CardImpl } from '../registry'

const CARD_ID = 'W078_ForcingJar'

const cardImpl = {
  prerequisiteCheck: (player, state) =>
    animalKeysForState(state).filter(animal => (player.resources[animal] ?? 0) > 0).length >= 2,
  effect: {
    id: CARD_ID,
    onBuy: () => ({
      type: 'leaf', actionId: 'special-effect', sourceCard: CARD_ID, params: { kind: 'set-counter', key: 'usage', value: 3 },
    }),
    onWorkStart: (_state, player) => {
      const tokens = player.cardStates[CARD_ID]?.counters?.usage ?? 0
      if (tokens <= 0 || (player.fruitTrees?.length ?? 0) === 0) return
      return {
        type: 'seq',
        optional: true,
        children: [
          { type: 'leaf', actionId: 'consume-card-counter', sourceCard: CARD_ID, params: { counter: 'usage', amount: 1 } },
          {
            type: 'leaf', actionId: 'grow-fruit-trees', sourceCard: CARD_ID,
            actionContext: { exactCost: { max: 1 }, levels: 2, autoResolveSingleSelection: true },
          },
        ],
      }
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W078_ForcingJar = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Forcing Jar",
    deck: "W",
    number: 78,
    category: "FARM_PLANNER",
    desc: ["Place 3 Usage tokens on this card. At the start of each Work Phase, you can return 1 Usage token from this card to immediately grow a Fruit Tree by 2 levels."],
    altCosts: [{ grain: 1 }, { reed: 1 }],
    prerequisite: "2 Animal types",
    requiresIrrigation: true,
  },
  presentation: { counters: ['usage'] },
  impl: cardImpl,
})

export const W078_ForcingJar_impl = W078_ForcingJar.impl
