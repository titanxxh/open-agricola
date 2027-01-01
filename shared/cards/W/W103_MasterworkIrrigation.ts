import { defineMinorCard } from '../card-source'
import type { ActionFlow } from '../../contract/types'
import { countTileWater } from '../../domain/canals'
import { createEventQuery } from '../../events/query'
import type { CardListenerRegistration } from '../card-listeners'
import { getFarmyardFields } from '../helpers/card-field'
import { bonusVpLeaf } from '../helpers/pay-gain-node'
import { positionKey } from '../../domain/farmyard-geometry'
import type { CardImpl } from '../registry'

const CARD_ID = 'W103_MasterworkIrrigation'
const ALL_SIDES = 4

const spendCounters = (amount: number): ActionFlow => ({
  type: 'seq',
  children: [
    { type: 'leaf', actionId: 'consume-card-counter', sourceCard: CARD_ID, params: { counter: 'usage', amount } },
    bonusVpLeaf(CARD_ID, amount),
  ],
})

const listener: CardListenerRegistration = {
  id: 'W103-masterwork-irrigation-after-sow',
  cardIds: [CARD_ID],
  phases: ['after'],
  actions: ['sow'],
  handler: ({ player, ownActionEvents, actionEvents }) => {
    const surrounded = new Set(getFarmyardFields(player).filter(field => countTileWater(player, field) === ALL_SIDES).map(positionKey))
    const sown = createEventQuery(ownActionEvents ?? actionEvents ?? []).filter('farm.sown').flatMap(({ sows }) => sows)
      .filter(({ location }) => location.kind === 'field' && location.playerId === player.id && surrounded.has(positionKey(location))).length
    const most = Math.min(sown, player.cardStates[CARD_ID]?.counters?.usage ?? 0)
    if (most === 0) return
    const children = Array.from({ length: most }, (_, index) => spendCounters(index + 1))
    return { sourceCard: CARD_ID, flow: { ...(children.length === 1 ? children[0]! : { type: 'xor', children }), optional: true } }
  },
}

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: () => ({
      type: 'leaf', actionId: 'special-effect', sourceCard: CARD_ID, params: { kind: 'set-counter', key: 'usage', value: 4 },
    }),
  },
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W103_MasterworkIrrigation = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Masterwork Irrigation",
    deck: "W",
    number: 103,
    category: "POINTS_PROVIDER",
    desc: ["Immediately place 4 Usage Counters on this card. Each time you sow on a <FIELD> tile that is next to 4 Canals, you can discard 1 of those Usage Counters to get 1 <SCORE>."],
    cost: { reed: 1, wood: 1 },
    extraVp: true,
    requiresIrrigation: true,
  },
  presentation: { counters: ['usage'] },
  impl: cardImpl,
})

export const W103_MasterworkIrrigation_impl = W103_MasterworkIrrigation.impl
