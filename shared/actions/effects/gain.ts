import type { ActionDefinition, ActionSpace, GameState, PlayerState, Resource } from '../../contract/types'
import type { EventSink, ResourceLocation, ResourceMovedEvent } from '../../contract/events'
import type { ReapTrigger } from '../helpers/reap-listener'
import { readSeasonalGrant, type SeasonalGrant } from '../../contract/seasonal-grant'
import { addCardResourceGained } from '../../cards/helpers/card-state'
import { gainConfigByActionId } from '../gain-config'
import {
  addResourcesFromBoard,
  addResourcesFromCards,
} from '../../session/stats'
import { findPlayerById } from '../../domain/player'

export const gainResources = (
  player: PlayerState,
  resources: Partial<Resource>,
) => {
  Object.keys(resources).forEach((key) => {
    const resourceKey = key as keyof Resource
    const amount = resources[resourceKey] ?? 0
    if (amount > 0) {
      player.resources[resourceKey] += amount
    }
  })
}

const positiveResources = (resources: Partial<Resource>): Partial<Resource> => {
  const out: Partial<Resource> = {}
  Object.entries(resources).forEach(([key, value]) => {
    if (typeof value !== 'number' || value <= 0) return
    out[key as keyof Resource] = value
  })
  return out
}

const emitGainEvent = (
  eventSink: EventSink | undefined,
  recipient: PlayerState,
  resources: Partial<Resource>,
  provenance: {
    sourceCard?: string
    sourceActionId?: string
    fromBoard?: boolean
    actorPlayerId?: string
    payer?: { playerId: string; resources: Partial<Resource> }
    sourceLocation?: ResourceLocation
    yieldSource?: ResourceMovedEvent['yieldSource']
    seasonalGrant?: SeasonalGrant
    trigger?: ReapTrigger
  } = {},
) => {
  const { sourceCard, sourceActionId, actorPlayerId, payer, sourceLocation, seasonalGrant, trigger } = provenance
  const gained = positiveResources(resources)
  const paid = payer ? positiveResources(payer.resources) : {}
  const usePayer = payer !== undefined && Object.keys(paid).length > 0
  const eventResources = usePayer ? paid : gained
  if (Object.keys(eventResources).length === 0) return
  eventSink?.emit<'resource.moved'>({
    type: 'resource.moved',
    resources: eventResources,
    from: usePayer
      ? { kind: 'player', playerId: payer.playerId }
      : sourceLocation
      ? sourceLocation
      : sourceCard
      ? { kind: 'card', playerId: actorPlayerId, cardId: sourceCard }
      : { kind: 'supply' },
    to: { kind: 'player', playerId: recipient.id },
    reason: sourceCard && !provenance.fromBoard ? 'cardEffect' : 'gain',
    ...(sourceActionId ? { sourceActionId } : {}),
    ...(sourceCard ? { sourceCardId: sourceCard } : {}),
    ...(provenance.yieldSource ? { yieldSource: provenance.yieldSource } : {}),
    ...(seasonalGrant ? { seasonalGrant } : {}),
    ...(trigger ? { trigger } : {}),
  })
}

export const grantCardEffectGain = (
  eventSink: EventSink | undefined,
  player: PlayerState,
  sourceCard: string,
  resources: Partial<Resource>,
  trigger?: ReapTrigger,
) => {
  gainResources(player, resources)
  emitGainEvent(eventSink, player, resources, { sourceCard, actorPlayerId: player.id, trigger })
  addResourcesFromCards(player, resources)
  addCardResourceGained(player, sourceCard, resources)
}

const resolveGain = (
  state: GameState,
  player: PlayerState,
  space?: ActionSpace,
  params?: Record<string, unknown>,
) => {
  const { recipientPlayerId, recipientMode, payerId, sourceActionId: actionId, ...rawGain } = (params ?? {}) as {
    recipientPlayerId?: string
    recipientMode?: 'self' | 'others'
    payerId?: string
    sourceActionId?: unknown
  } & Partial<Resource>
  const sourceActionId = typeof actionId === 'string' && actionId ? actionId : undefined
  const gained = positiveResources(Object.keys(rawGain).length > 0
    ? rawGain : gainConfigByActionId.get(space?.id ?? '') ?? {})
  const target = recipientPlayerId ? findPlayerById(state, recipientPlayerId) : player
  const recipients = recipientMode === 'others'
    ? state.players.filter((entry) => entry.id !== player.id)
    : target ? [target] : []
  const payer = payerId ? findPlayerById(state, payerId) : undefined
  const paid: Partial<Resource> = payerId
    ? Object.fromEntries(Object.entries(gained).map(([key, amount]) => [key, amount * recipients.length]))
    : {}
  return { gained, recipients, payerId, payer, paid, sourceActionId }
}

const canTransferGain = ({ payerId, payer, paid }: ReturnType<typeof resolveGain>) =>
  !payerId || (payer !== undefined && Object.entries(paid).every(([key, amount]) =>
    (payer.resources[key as keyof Resource] ?? 0) >= amount))

export const gainAction: ActionDefinition = {
  id: 'gain',
  nameKey: 'actions.gain.name',
  descriptionKey: 'actions.gain.description',
  roundAvailable: 1,
  gainPerRound: {},
  canBeExecutedByPlayer: (state, player, context) =>
    canTransferGain(resolveGain(state, player, context?.space, context?.params)),
  previewEffect: ({ state, player, space, params }) => {
    const transfer = resolveGain(state, player, space, params)
    if (!transfer.payer && transfer.recipients.length === 1 && transfer.recipients[0]?.id === player.id) {
      return { kind: 'resourceExchange', resourcesGained: transfer.gained }
    }
    const actor = (recipient: PlayerState) => ({ playerId: recipient.id, name: recipient.name, nameIsDefault: recipient.nameIsDefault ?? false, index: state.players.indexOf(recipient) })
    return { kind: 'resourceTransfer', resources: transfer.gained, recipients: transfer.recipients.map(actor), ...(transfer.payer ? { payer: actor(transfer.payer) } : {}) }
  },
  execute: ({ state, player, space, params, sourceCard, actionContext, eventSink }) => {
    const transfer = resolveGain(state, player, space, params)
    if (!canTransferGain(transfer)) return { type: 'fail', errorKey: 'log.exchangeFail' }
    const { gained, recipients, payerId, payer, paid, sourceActionId } = transfer
    const sourceLocation = (actionContext?.sourceLocation as ResourceLocation | undefined) ??
      (!sourceCard && state.actionSpaces.some((entry) => entry.id === space.id)
        ? { kind: 'actionSpace' as const, spaceId: space.id } : undefined)
    const fromBoard = !payer && (sourceActionId !== undefined || sourceLocation?.kind === 'actionSpace')
    if (payer) {
      for (const [key, amount] of Object.entries(paid)) {
        payer.resources[key as keyof Resource] -= amount
      }
    }

    for (const recipient of recipients) {
      gainResources(recipient, gained)
      emitGainEvent(
        eventSink,
        recipient,
        gained,
        {
          sourceCard,
          sourceActionId,
          fromBoard,
          actorPlayerId: player.id,
          payer: payerId ? { playerId: payerId, resources: gained } : undefined,
          sourceLocation,
          yieldSource: actionContext?.yieldSource === 'fruitTree' ? 'fruitTree' : undefined,
        },
      )
      if (fromBoard) {
        addResourcesFromBoard(recipient, gained)
      } else if (sourceCard) {
        addResourcesFromCards(recipient, gained)
      } else if (recipient.id === player.id) {
        addResourcesFromBoard(recipient, gained)
      }
    }

    if (sourceCard && payer) {
      for (const recipient of recipients) addCardResourceGained(recipient, sourceCard, gained)
    } else if (sourceCard && !fromBoard && recipients.length > 0) {
      const totalGain = Object.fromEntries(
        Object.entries(gained).map(([k, v]) => [k, v * recipients.length]),
      ) as Partial<Resource>
      addCardResourceGained(player, sourceCard, totalGain)
    }

    const extraData: Record<string, unknown> = {}
    if (payerId && Object.values(paid).some((amount) => (amount ?? 0) > 0)) {
      extraData.actionDetailDeltas = [{ playerId: payerId, costs: paid }]
    }

    return {
      type: 'ok' as const,
      resourcesGained: gained,
      ...(Object.keys(extraData).length > 0 ? { extraData } : {}),
    }
  },
}

const createBonusAction = (
  id: string,
  gain: { wood?: number; food?: number; grain?: number },
): ActionDefinition => ({
  id,
  nameKey: `actions.${id}.name`,
  descriptionKey: `actions.${id}.description`,
  roundAvailable: 1,
  gainPerRound: {},
  canBeExecutedByPlayer: () => true,
  execute: ({ player, eventSink, actionContext }) => {
    gainResources(player, gain)
    addResourcesFromBoard(player, gain)
    emitGainEvent(eventSink, player, gain, { seasonalGrant: readSeasonalGrant(actionContext?.seasonalGrant) })
    return { type: 'ok', resourcesGained: gain }
  },
})

export const bonusWoodAction = createBonusAction('bonus-wood', { wood: 1 })
export const bonusFoodAction = createBonusAction('bonus-food', { food: 1 })
export const bonusGrainAction = createBonusAction('bonus-grain', { grain: 1 })
