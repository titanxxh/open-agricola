import { defineMinorCard } from '../card-source'
import type { FarmTilePosition } from '../../contract/types'
import type { CardListenerContext, CardListenerRegistration } from '../card-listeners'
import { getActionFarmOperations } from '../helpers/farmyard-events'
import { getActionNewlyEnclosedPastures } from '../helpers/fence-events'
import { getLoadedMills, unloadMillsFlow } from '../helpers/mill'
import type { CardImpl } from '../registry'

const CARD_ID = 'W108_BeatenPath'

const isAdjacent = (tile: FarmTilePosition, other: FarmTilePosition) =>
  Math.abs(tile.row - other.row) + Math.abs(tile.col - other.col) === 1

const newFieldAndPastureTiles = (context: CardListenerContext): FarmTilePosition[] =>
  context.actionId === 'fence' ? getActionNewlyEnclosedPastures(context).flat()
    : (getActionFarmOperations(context) ?? []).flatMap(({ kind, playerId, positions }) =>
      playerId === context.player.id && kind === 'plow' ? positions : [])

const listener: CardListenerRegistration = {
  id: 'W108-beaten-path-after-field-or-pasture',
  cardIds: [CARD_ID],
  phases: ['after'],
  actions: ['plow', 'fence'],
  handler: context => {
    const { state, player } = context
    const tiles = newFieldAndPastureTiles(context)
    const mills = getLoadedMills(player).filter(mill => tiles.some(tile => isAdjacent(mill, tile)))
    return mills.length > 0 ? { flow: unloadMillsFlow(state, player, mills), sourceCard: CARD_ID } : undefined
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W108_BeatenPath = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Beaten Path",
    deck: "W",
    number: 108,
    category: "GOODS_PROVIDER",
    desc: ["Each time you plow a <FIELD> or build a Pasture, if either is adjacent to a Mill, you immediately get all Goods from that Mill."],
    cost: {},
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W108_BeatenPath_impl = W108_BeatenPath.impl
