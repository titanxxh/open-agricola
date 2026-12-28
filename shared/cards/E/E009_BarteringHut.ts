import { defineMinorCard } from '../card-source'
import type { ActionFlow, PlayerState } from '../../contract/types'
import { registerAdHocAction } from '../../actions/helpers/ad-hoc-action-registry'
import type { CardImpl } from '../registry'

const CARD_ID = 'E009_BarteringHut'
const NEXT_TRADE = 'card_E009_BarteringHut_trade'
const BUILDING_RESOURCES = ['wood', 'clay', 'reed', 'stone'] as const
const TRADES = [{ animal: 'sheep', cost: 2 }, { animal: 'boar', cost: 3 }, { animal: 'cattle', cost: 4 }] as const

const payOne: ActionFlow = {
  type: 'xor',
  children: BUILDING_RESOURCES.map((resource) => ({ type: 'leaf', actionId: 'pay', sourceCard: CARD_ID, params: { [resource]: 1 } })),
}

const trade = (player: PlayerState, then: ActionFlow[] = []): ActionFlow | undefined => {
  const held = BUILDING_RESOURCES.reduce((sum, resource) => sum + (player.resources[resource] ?? 0), 0)
  const affordable = TRADES.filter(({ cost }) => cost <= held)
  if (affordable.length === 0) return
  return {
    type: 'xor',
    optional: true,
    children: affordable.map(({ animal, cost }) => ({
      type: 'seq',
      children: [
        { type: 'leaf', actionId: 'gain', sourceCard: CARD_ID, params: { [animal]: 1 } },
        ...Array.from({ length: cost }, () => payOne),
        ...then,
      ],
    })),
  }
}

registerAdHocAction({
  id: NEXT_TRADE,
  nameKey: `cards.${CARD_ID}.name`,
  descriptionKey: `cards.${CARD_ID}.name`,
  roundAvailable: 1,
  gainPerRound: {},
  canBeExecutedByPlayer: () => true,
  execute: ({ player }) => {
    const flow = trade(player)
    return flow ? { type: 'flow', flow } : { type: 'ok' }
  },
})

const cardImpl = {
  effect: {
  id: CARD_ID,
  onBuy: (_state, player) => trade(player, [{ type: 'leaf', actionId: NEXT_TRADE, sourceCard: CARD_ID }]),
},
  reaches: [] as readonly string[],
} satisfies CardImpl

export const E009_BarteringHut = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: 'Bartering Hut',
    deck: 'E',
    number: 9,
    category: 'LIVESTOCK_PROVIDER',
    desc: ['Up to two times: Immediately spend any 2/3/4 building resources for 1 <SHEEP>/<PIG>/<CATTLE> from the general supply.'],
    passing: true,
  },
  impl: cardImpl,
})

export const E009_BarteringHut_impl = E009_BarteringHut.impl
