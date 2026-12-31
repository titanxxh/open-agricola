import type { PlayerState } from '../../contract/types'
import { defineMajorCard } from '../card-source'
import type { CardSourceMetaInput } from '../card-source'
import { getStoredResource } from '../helpers/card-storage'
import type { CardImpl } from '../registry'

const CARD_ID = 'Major_Moor_BiogasPlant'
const fuel = { fuel: 2 }
const storedFuel = (player: PlayerState) => getStoredResource(player, CARD_ID, 'fuel')

const cardImpl = {
  listeners: [{
    id: CARD_ID + '-exchange',
    cardIds: [CARD_ID],
    actions: ['anytime'],
    phases: ['anytime'],
    preScoring: true,
    handler: () => ({
      flow: { type: 'leaf', actionId: 'exchange', sourceCard: CARD_ID, actionContext: { directTrade: { from: { grain: 1 }, to: fuel, sourceId: CARD_ID } } },
      sourceCard: CARD_ID,
    }),
  }, {
    id: CARD_ID + '-store',
    cardIds: [CARD_ID],
    actions: ['exchange'],
    phases: ['immediatelyAfter'],
    mandatory: true,
    handler: ({ sourceCard }) => sourceCard === CARD_ID ? {
      flow: { type: 'leaf', actionId: 'store-on-card', sourceCard: CARD_ID, params: { ...fuel, fromPlayerSupply: true } },
      sourceCard: CARD_ID,
      countCardUse: false,
    } : undefined,
  }, {
    id: CARD_ID + '-heating',
    cardIds: [CARD_ID],
    actions: ['heating'],
    phases: ['computeCosts'],
    handler: ({ player }) => ({
      paymentResourceProviders: [{
        key: `${CARD_ID}:fuel`,
        sourceCard: CARD_ID,
        available: storedFuel(player),
        covers: [{ resource: 'fuel', costAmount: 1, paymentAmount: 1 }],
        consume: { type: 'cardCounter', playerId: player.id, cardId: CARD_ID, resource: 'fuel' },
      }],
    }),
  }],
  effect: {
    id: CARD_ID,
    computeBonusScore: (_state, player) => [3, 5, 7].filter(threshold => storedFuel(player) >= threshold).length,
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const Major_Moor_BiogasPlant = defineMajorCard({
  meta: {
    id: CARD_ID,
    name: 'Biogas Plant',
    deck: 'major',
    number: 100,
    category: 'GOODS_PROVIDER',
    cost: { stone: 2, grain: 1 },
    vp: 3,
    extraVp: true,
    requiresFarmersOfTheMoor: true,
    desc: [
      'At any time, you can exchange <GRAIN> for 2 <FUEL>. Return the <GRAIN> to the general supply and put the <FUEL> on this card.',
      'During Harvest, you can remove any number of <FUEL> from this card and use them to heat your House.',
      'At the end of the game, you get 1/2/3 <SCORE> for 3/5/7 <FUEL> on this card.',
    ],
  } satisfies CardSourceMetaInput,
  presentation: { counters: ['fuel'] },
  impl: cardImpl,
})
