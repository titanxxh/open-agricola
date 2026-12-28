import { defineOccupationCard } from '../card-source'
import type { CardListenerRegistration, CardListenerContext } from '../card-listeners'
import type { ActionHookResult } from '../../actions/hooks'
import type { PlayerState } from '../../contract/types'
import { gainLeaf } from '../helpers/pay-gain-node'
import { readCardExtraData } from '../helpers/card-state'
import { readTurnScopeToken } from '../helpers/turn-token'
import type { CardImpl } from '../registry'

const CARD_ID = 'A119_FirewoodCollector'
const TRIGGER_SPACES = new Set(['farmland', 'grain-seeds', 'grain-utilization', 'cultivation'])
const WOOD_DUE_KEY = 'woodDue'

type WoodDue = { token: number; count: number }

const woodDueThisTurn = (player: PlayerState, token: number): number => {
  const due = readCardExtraData<WoodDue>(player, CARD_ID, WOOD_DUE_KEY)
  return due?.token === token ? due.count : 0
}

const listener: CardListenerRegistration = {
  id: 'A119-firewood-collector-after-place-farmer',
  cardIds: [CARD_ID],
  mandatory: true,
  phases: ['after'],
  actionSpaces: 'all',
  handler: (context: CardListenerContext): ActionHookResult | void => {
    if (!context.space || !TRIGGER_SPACES.has(context.space.id)) return
    const token = readTurnScopeToken(context.player)
    if (token === undefined) return { flow: gainLeaf(CARD_ID, { wood: 1 }), sourceCard: CARD_ID }
    return {
      flow: {
        type: 'leaf', actionId: 'special-effect', sourceCard: CARD_ID,
        params: { kind: 'set-extra-data', key: WOOD_DUE_KEY, value: { token, count: woodDueThisTurn(context.player, token) + 1 }, silent: true },
      },
      sourceCard: CARD_ID,
      countCardUse: false,
    }
  },
}

const cardImpl = {
  listeners: [listener],
  effect: {
    id: CARD_ID,
    onEndTurn: (_state, player) => {
      const token = readTurnScopeToken(player)
      if (token === undefined) return
      const count = woodDueThisTurn(player, token)
      if (count > 0) return gainLeaf(CARD_ID, { wood: count })
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const A119_FirewoodCollector = defineOccupationCard({
  meta: {
    id: "A119_FirewoodCollector",
    name: "Firewood Collector",
    deck: "A",
    number: 119,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Each time you use the __Farmland__, __Grain Seeds__, __Grain Utilization__, or __Cultivation__ action space, at the end of that turn, you get 1 <WOOD>."],
    cost: {},
    players: "1+",
  },
  impl: cardImpl,
})

export const A119_FirewoodCollector_impl = A119_FirewoodCollector.impl
