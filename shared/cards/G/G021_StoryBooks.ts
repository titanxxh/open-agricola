import { defineMinorCard } from '../card-source'
import { readCardExtraData } from '../helpers/card-state'
import { gainLeaf } from '../helpers/pay-gain-node'
import { animalKeysForState } from '../../contract/animals'

const CARD_ID = 'G021_StoryBooks'

export const G021_StoryBooks = defineMinorCard({
  meta: {
    id: "G021_StoryBooks",
    name: "Story Books",
    deck: "G",
    number: 21,
    category: "ACTIONS_BOOSTER",
    desc: ["At the end of each Work Phase in which you have taken a __Family Growth__ action, you get 1 Animal of your choice."],
    cost: { wood: 1, reed: 1 },
    implemented: true,
  },
  impl: {
    listeners: [
      {
        id: CARD_ID,
        cardIds: [CARD_ID],
        zones: ['hand', 'played'],
        actions: ['family-growth'],
        phases: ['after'],
        requiresTrueAction: true,
        mandatory: true,
        handler: ({ state }) =>
          state.roundPhase === 'work'
            ? {
                countCardUse: false,
                flow: {
                  type: 'leaf',
                  actionId: 'special-effect',
                  sourceCard: CARD_ID,
                  params: { kind: 'set-extra-data', key: 'growth', value: state.round },
                },
              }
            : undefined,
      },
    ],
    effect: {
      id: CARD_ID,
      onAllWorkersPlaced: (state, player) =>
        readCardExtraData(player, CARD_ID, 'growth') === state.round
          ? { type: 'xor', children: animalKeysForState(state).map(k => gainLeaf(CARD_ID, { [k]: 1 })) }
          : undefined,
    },
  },
})
