import { defineOccupationCard } from '../card-source'
import { pushToCardStack, getCardStack, writeCardInfobox } from '../helpers/card-state'
import type { ActionFlow, PlayerState } from '../../contract/types'
import type { CardImpl } from '../registry'
import { getFarmyardFields } from '../helpers/card-field'
import type { CardListenerContext, CardListenerRegistration } from '../card-listeners'
import { isHarvestReap } from '../../actions/helpers/reap-listener'
import { createEventQuery } from '../../events/query'
import { positionKey } from '../../domain/farm'

const CARD_ID = 'D126_FieldCultivator'
const STACK_ITEMS = ['wood', 'clay', 'reed', 'stone', 'reed', 'clay', 'wood']

const updateInfobox = (player: PlayerState) => {
  const stack = getCardStack(player, CARD_ID)
  if (stack.length > 0) {
    writeCardInfobox(player, CARD_ID, `${stack.length} goods`)
  }
}

const takeTopGoods = (player: PlayerState, fieldsHarvested: number): ActionFlow | undefined => {
  const stack = getCardStack(player, CARD_ID)
  const popsNeeded = Math.min(fieldsHarvested, stack.length)
  if (popsNeeded <= 0) return

  const children: ActionFlow[] = []
  for (let i = 0; i < popsNeeded; i++) {
    children.push({ type: 'leaf', actionId: 'pop-card-stack', sourceCard: CARD_ID })
  }
  children.push({
    type: 'leaf',
    actionId: 'special-effect',
    sourceCard: CARD_ID,
    params: { kind: 'set-infobox', text: `${Math.max(0, stack.length - popsNeeded)} goods` },
  })
  return { type: 'seq', children }
}

const reapedFarmyardFieldCount = (context: CardListenerContext): number => {
  const farmyardFields = new Set(getFarmyardFields(context.player).map(positionKey))
  const reaped = new Set<string>()
  for (const event of createEventQuery(context.ownActionEvents ?? context.actionEvents ?? []).filter('resource.moved')) {
    if (event.type !== 'resource.moved' || event.reason !== 'reap') continue
    if (event.from.kind !== 'field' || event.from.playerId !== context.player.id) continue
    const key = positionKey(event.from)
    if (farmyardFields.has(key)) reaped.add(key)
  }
  return reaped.size
}

const extraFieldPhaseListener: CardListenerRegistration = {
  id: 'D126-field-cultivator-after-reap',
  cardIds: [CARD_ID],
  actions: ['reap'],
  phases: ['after'],
  mandatory: true,
  handler: (context) => {
    if (isHarvestReap(context)) return
    const flow = takeTopGoods(context.player, reapedFarmyardFieldCount(context))
    if (flow) return { sourceCard: CARD_ID, flow }
  },
}

const cardImpl = {
  listeners: [extraFieldPhaseListener],
  effect: {
  id: CARD_ID,
  onBuy: (_state, player) => {
    pushToCardStack(player, CARD_ID, STACK_ITEMS)
    updateInfobox(player)
  },
  onAfterReap: (state, player) => {
    const summary = state.harvestReapSummary?.[player.id]
    if (!summary) return
    const farmyardFields = new Set(getFarmyardFields(player).map(positionKey))
    const fieldsHarvested = summary.harvestedPositions
      ?.filter((position) => farmyardFields.has(positionKey(position))).length ?? 0
    return takeTopGoods(player, fieldsHarvested)
  },
},
  reaches: [] as readonly string[],
} satisfies CardImpl

export const D126_FieldCultivator = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: 'Field Cultivator',
    deck: 'D',
    number: 126,
    category: 'BUILDING_RESOURCE_PROVIDER',
    desc: ['Pile 1 <WOOD>, 1 <CLAY>, 1 <REED>, 1 <STONE>, 1 <REED>, 1 <CLAY>, and 1 <WOOD> on this card. Each time you harvest a <FIELD> tile, you can also take the top good from the pile.'],
    cost: {},
    players: '1+',
  },
  presentation: { stack: true },
  impl: cardImpl,
})

export const D126_FieldCultivator_impl = D126_FieldCultivator.impl
