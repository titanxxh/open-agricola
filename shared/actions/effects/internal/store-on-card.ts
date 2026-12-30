import type { ActionDefinition, PlayerState, Resource } from '../../../contract/types'
import { REAL_RESOURCE_KEYS } from '../../../contract/resource-keys'
import { isAnimalResourceKey } from '../../../domain/animal-payment'
import { getMill } from '../../../domain/mills'
import { initCardState } from '../../../cards/helpers/card-state'

const supplyGoods: readonly (keyof Resource)[] = REAL_RESOURCE_KEYS.filter(key =>
  key !== 'begging' && !isAnimalResourceKey(key),
)

const pickRealGoods = (stored: Partial<Resource>): Partial<Resource> =>
  Object.fromEntries(REAL_RESOURCE_KEYS.flatMap(key => stored[key] ? [[key, stored[key]]] : []))

const storageGoods = (player: PlayerState, params: Record<string, unknown> = {}): Partial<Resource> | undefined => {
  const { fromPlayerSupply, ...amounts } = params
  const stored: Partial<Resource> = {}
  for (const [key, amount] of Object.entries(amounts)) {
    const resource = key as keyof Resource
    if (fromPlayerSupply === true) {
      if (!supplyGoods.includes(resource) || typeof amount !== 'number' || !Number.isSafeInteger(amount)) return
      if (amount <= 0 || amount > (player.resources[resource] ?? 0)) return
    }
    if (typeof amount === 'number' && amount > 0) stored[resource] = amount
  }
  if (fromPlayerSupply === true && !Object.keys(stored).length) return
  return stored
}

export const storeOnCardAction: ActionDefinition = {
  id: 'store-on-card',
  nameKey: 'actions.store-on-card.name',
  descriptionKey: 'actions.store-on-card.description',
  roundAvailable: 1,
  gainPerRound: {},
  canBeExecutedByPlayer: (_state, player, context) =>
    context?.params?.fromPlayerSupply !== true || (!!context.sourceCard && !!storageGoods(player, context.params)),
  previewEffect: ({ player, params, sourceCard }) => {
    if (params?.fromPlayerSupply !== true || !sourceCard) return
    const resources = storageGoods(player, params)
    if (!resources) return
    return { kind: 'resourceMovement', resources, from: { kind: 'player' }, to: { kind: 'card', cardId: sourceCard } }
  },
  execute: ({ player, params, sourceCard, eventSink }) => {
    const stored = storageGoods(player, params)
    if (!sourceCard || !stored) return { type: 'fail', errorKey: 'log.exchangeFail' }
    const counters = initCardState(player, sourceCard)
    for (const [key, amount] of Object.entries(stored)) counters[key] = (counters[key] ?? 0) + amount
    if (params?.fromPlayerSupply === true) {
      for (const key of supplyGoods) {
        const amount = stored[key]
        if (amount) player.resources[key] = (player.resources[key] ?? 0) - amount
      }
      eventSink.emit<'resource.moved'>({
        type: 'resource.moved', resources: stored, reason: 'cardEffect', sourceCardId: sourceCard,
        from: { kind: 'player', playerId: player.id },
        to: { kind: 'card', playerId: player.id, cardId: sourceCard },
      })
    }
    const mill = getMill(player, sourceCard)
    const goods = pickRealGoods(stored)
    if (mill && Object.keys(goods).length > 0) {
      eventSink.emit<'resource.moved'>({
        type: 'resource.moved', resources: goods, reason: 'cardEffect', sourceCardId: sourceCard,
        from: { kind: 'supply' },
        to: { kind: 'field', playerId: player.id, row: mill.row, col: mill.col },
      })
    }
    return { type: 'ok', extraData: { stored } }
  },
}
