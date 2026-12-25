import { defineOccupationCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import { readCardExtraData } from '../helpers/card-state'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'F123_Politician'
const listener: CardListenerRegistration = {
  id: 'F123-politician-exchange',
  cardIds: [CARD_ID],
  phases: ['anytime'],
  actions: ['anytime'],
  handler: ({ state, player }) => {
    const uses = readCardExtraData(player, CARD_ID, 'usedRound') === state.round
      ? readCardExtraData<number>(player, CARD_ID, 'uses') ?? 0
      : 0
    if (uses >= 2) return
    const offered = (['reed', 'stone'] as const).filter(resource => player.resources[resource] >= 1)
    if (offered.length === 0) return
    return {
      flow: {
        type: 'xor',
        children: offered.map(resource => ({
          type: 'seq',
          children: [
            {
              type: 'leaf',
              actionId: 'exchange',
              sourceCard: CARD_ID,
              actionContext: {
                directTrade: { from: { [resource]: 1 }, to: { [resource === 'reed' ? 'stone' : 'reed']: 1 }, sourceId: CARD_ID },
              },
            },
            {
              type: 'leaf',
              actionId: 'special-effect',
              sourceCard: CARD_ID,
              params: { kind: 'set-extra-data', key: 'usedRound', value: state.round },
            },
            {
              type: 'leaf',
              actionId: 'special-effect',
              sourceCard: CARD_ID,
              params: { kind: 'set-extra-data', key: 'uses', value: uses + 1 },
            },
          ],
        })),
      },
      sourceCard: CARD_ID,
    }
  },
}

const cardImpl = {
  listeners: [listener],
  effect: {
    id: CARD_ID,
    onBuy: () => gainLeaf(CARD_ID, { stone: 1 }),
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const F123_Politician = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Politician",
    deck: "F",
    number: 123,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["When you play this card, you immediately get 1 <STONE>. Twice per Round, you can use this card to exchange 1 <REED> for 1 <STONE> or vice versa."],
    cost: {},
    players: "1+",
  },
  impl: cardImpl,
})

export const F123_Politician_impl = F123_Politician.impl
