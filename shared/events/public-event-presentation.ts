import type { GameEvent, ResourceLocation } from '../contract/events'
import { extendedResourceKeyList } from '../contract/state-constants'
import type { Resource } from '../contract/types'
import { eventInfoboxText, type PlayerNames } from '../projections/card-infobox'
import { cardText, t, type Locale } from '../i18n'

export type PublicEventNotification = {
  id: string
  kind: 'resource' | 'payment' | 'action' | 'future' | 'farm' | 'card'
  message: string
}

export type PublicEventNotificationBatch = {
  notifications: PublicEventNotification[]
  nextCursor: number | null
}

export type PublicEventFarmTileHighlightTarget = { playerId: string; key: string }
export type PublicEventFenceEdgeHighlightTarget = { playerId: string; edgeId: string }

export type PublicEventHighlightTargets = {
  actionIds: string[]
  farmTiles: PublicEventFarmTileHighlightTarget[]
  fenceEdges: PublicEventFenceEdgeHighlightTarget[]
}

export type PublicEventResourceAnimationEndpoint =
  | { kind: 'actionSpace'; actionId: string }
  | { kind: 'playerResources'; playerId: string }
  | { kind: 'farmTile'; playerId: string; key: string }
  | { kind: 'supply' }

export type PublicEventResourceAnimation = {
  id: string
  resources: Partial<Resource>
  from: PublicEventResourceAnimationEndpoint
  to: PublicEventResourceAnimationEndpoint
  kind: 'move' | 'exchange' | 'payment'
}

export type PublicEventCardPassAnimation = {
  id: string
  eventId: string
  cardId: string
  fromPlayerId: string
  toPlayerId: string
}

export type PublicEventFeedback = {
  notifications: PublicEventNotification[]
  highlights: PublicEventHighlightTargets
  resourceAnimations: PublicEventResourceAnimation[]
  cardPassAnimations: PublicEventCardPassAnimation[]
}

export type PublicEventFeedbackBatch = PublicEventNotificationBatch & PublicEventFeedback

const positiveResources = (resources: Partial<Resource>): Partial<Resource> =>
  Object.fromEntries(
    extendedResourceKeyList
      .map((key) => [key, resources[key] ?? 0] as const)
      .filter(([, amount]) => amount > 0),
  ) as Partial<Resource>

const resourceText = (resources: Partial<Resource>, locale: Locale): string =>
  extendedResourceKeyList
    .filter((key) => (resources[key] ?? 0) > 0)
    .map((key) => `${resources[key]} ${t(locale, `resources.${key}`)}`)
    .join(t(locale, 'ui.publicEvents.resourceSeparator'))

const cardName = (locale: Locale, cardId: string): string => cardText(locale, cardId).name

const actionName = (locale: Locale, actionId: string): string => {
  for (const key of [`actions.${actionId}.name`, `moor.specialActions.${actionId}`]) {
    const name = t(locale, key)
    if (name !== key) return name
  }
  return actionId
}

const accumulationTargetText = (event: Extract<GameEvent, { type: 'resource.accumulated' }>, locale: Locale): string => {
  if (event.to.kind === 'actionSpace') return actionName(locale, event.to.spaceId)
  if (event.to.kind === 'card') return cardName(locale, event.to.cardId)
  return t(locale, 'ui.publicEvents.roundTarget', { round: event.to.round })
}

const actionLabel = (event: GameEvent, locale: Locale): string =>
  actionName(locale, 'actionId' in event ? event.actionId : event.sourceActionId ?? '')

export const emptyPublicEventHighlightTargets = (): PublicEventHighlightTargets => ({
  actionIds: [],
  farmTiles: [],
  fenceEdges: [],
})

const actionIdFromLocation = (location: ResourceLocation | undefined): string | null =>
  location?.kind === 'actionSpace' ? location.spaceId : null

const farmTileFromLocation = (location: ResourceLocation | undefined): PublicEventFarmTileHighlightTarget | null =>
  location?.kind === 'field'
    ? { playerId: location.playerId, key: `${location.row}-${location.col}` }
    : null

const endpointFromLocation = (
  location: ResourceLocation | undefined,
): PublicEventResourceAnimationEndpoint | null => {
  if (!location) return null
  if (location.kind === 'supply') return { kind: 'supply' }
  if (location.kind === 'player') return { kind: 'playerResources', playerId: location.playerId }
  if (location.kind === 'actionSpace') return { kind: 'actionSpace', actionId: location.spaceId }
  if (location.kind === 'field') return { kind: 'farmTile', playerId: location.playerId, key: `${location.row}-${location.col}` }
  return null
}

const pushUnique = <T>(
  values: T[],
  seen: Set<string>,
  key: string,
  value: T,
) => {
  if (seen.has(key)) return
  seen.add(key)
  values.push(value)
}

const animationKey = (animation: PublicEventResourceAnimation): string =>
  `${animation.id}:${animation.kind}:${JSON.stringify(animation.from)}:${JSON.stringify(animation.to)}:${JSON.stringify(positiveResources(animation.resources))}`

const pushAnimation = (
  animations: PublicEventResourceAnimation[],
  seen: Set<string>,
  animation: PublicEventResourceAnimation,
) => {
  const resources = positiveResources(animation.resources)
  if (Object.keys(resources).length === 0) return
  const normalized = { ...animation, resources }
  pushUnique(animations, seen, animationKey(normalized), normalized)
}

const paymentText = (event: Extract<GameEvent, { type: 'resource.paid' }>, locale: Locale): string => {
  const sources = event.paymentSources
  if (!sources?.some(({ from }) => from.kind === 'card' || from.kind === 'actionSpace')) {
    return resourceText(event.resources, locale)
  }
  return sources.flatMap(({ from, resources }) => {
    const goods = resourceText(resources, locale)
    if (!goods) return []
    if (from.kind === 'card') return [`${goods} (${cardName(locale, from.cardId)})`]
    if (from.kind === 'actionSpace') return [`${goods} (${actionName(locale, from.spaceId)})`]
    if (from.kind === 'player') {
      const seat = /^p([1-9]\d*)$/.exec(from.playerId)
      if (seat) return [`${goods} (${t(locale, 'ui.defaultPlayerName', { number: seat[1] })})`]
    }
    return [goods]
  }).join(t(locale, 'ui.publicEvents.resourceSeparator'))
}

const messageForPublicEvent = (
  event: GameEvent,
  locale: Locale,
  playerNames: PlayerNames,
): PublicEventNotification | null => {
  if (event.type === 'resource.exchanged') {
    const paid = resourceText(positiveResources(event.paid), locale)
    const gained = resourceText(positiveResources(event.gained), locale)
    return {
      id: event.id,
      kind: 'resource',
      message: t(locale, 'ui.publicEvents.resourcesExchanged', { paid, gained }),
    }
  }
  if (event.type === 'resource.paid') {
    const paid = paymentText(event, locale)
    if (!paid) return null
    return {
      id: event.id,
      kind: 'payment',
      message: t(locale, 'ui.publicEvents.resourcesPaid', { paid }),
    }
  }
  if (event.type === 'action.accumulated') {
    const resources = positiveResources(event.resources)
    if (Object.keys(resources).length === 0) return null
    return {
      id: event.id,
      kind: 'resource',
      message: t(locale, 'ui.publicEvents.actionAccumulated', { action: actionName(locale, event.spaceId), resources: resourceText(resources, locale) }),
    }
  }
  if (event.type === 'resource.accumulated') {
    if (event.silent) return null
    const resources = positiveResources(event.resources)
    if (Object.keys(resources).length === 0) return null
    const target = accumulationTargetText(event, locale)
    return {
      id: event.id,
      kind: 'resource',
      message: t(locale, 'ui.publicEvents.resourceAccumulated', { target, resources: resourceText(resources, locale) }),
    }
  }
  if (event.type === 'action.revealed') {
    return {
      id: event.id,
      kind: 'action',
      message: t(locale, 'ui.publicEvents.actionRevealed', { action: actionName(locale, event.actionId) }),
    }
  }
  if (event.type === 'action.exclusiveUseSet' || event.type === 'action.exclusiveUseCleared') {
    const action = actionLabel(event, locale)
    return {
      id: event.id,
      kind: 'action',
      message: t(locale, event.type === 'action.exclusiveUseSet' ? 'ui.publicEvents.actionReserved' : 'ui.publicEvents.actionReservationCleared', { action }),
    }
  }
  if (event.type === 'futureMeeple.queued') {
    return {
      id: event.id,
      kind: 'future',
      message: t(locale, 'ui.publicEvents.futureWorkerQueued', { card: cardName(locale, event.cardId) }),
    }
  }
  if (event.type === 'futureMeeple.removed') {
    return {
      id: event.id,
      kind: 'future',
      message: t(locale, 'ui.publicEvents.futureWorkerRemoved', { card: cardName(locale, event.cardId) }),
    }
  }
  if (event.type === 'futureMeeple.resolved') {
    return {
      id: event.id,
      kind: 'future',
      message: t(locale, 'ui.publicEvents.futureWorkerResolved', { card: cardName(locale, event.cardId) }),
    }
  }
  if (event.type === 'worker.promoted') {
    return {
      id: event.id,
      kind: 'action',
      message: t(locale, 'ui.publicEvents.newbornPromoted', { worker: event.workerId }),
    }
  }
  if (event.type === 'card.infoboxChanged') {
    return {
      id: event.id,
      kind: 'card',
      message: t(locale, 'ui.publicEvents.cardNote', { card: cardName(locale, event.cardId), text: eventInfoboxText(event, playerNames) }),
    }
  }
  if (event.type === 'card.stackChanged') {
    const resources = positiveResources(event.resources ?? {})
    if (Object.keys(resources).length === 0) return null
    const sign = (typeof event.delta === 'number' && event.delta < 0) || event.reason === 'take' ? '-' : '+'
    return {
      id: event.id,
      kind: 'card',
      message: t(locale, 'ui.publicEvents.cardResources', { card: cardName(locale, event.cardId), sign, resources: resourceText(resources, locale) }),
    }
  }
  if (event.type === 'card.swappedWithBoard') {
    return {
      id: event.id,
      kind: 'card',
      message: t(locale, 'ui.publicEvents.cardSwapped', { from: cardName(locale, event.fromPlayerCardId), to: cardName(locale, event.toPlayerCardId) }),
    }
  }
  if (event.type === 'card.returnedToBoard') {
    return {
      id: event.id,
      kind: 'card',
      message: t(locale, 'ui.publicEvents.cardReturned', { card: cardName(locale, event.cardId) }),
    }
  }
  if (event.type === 'card.pledged') {
    return {
      id: event.id,
      kind: 'card',
      message: t(locale, 'ui.publicEvents.cardPledged', { card: cardName(locale, event.cardId) }),
    }
  }
  if (event.type === 'card.revealed') {
    return {
      id: event.id,
      kind: 'card',
      message: t(locale, 'ui.publicEvents.cardRevealed', { card: cardName(locale, event.cardId) }),
    }
  }
  if (event.type === 'farm.fenceBuilt') {
    return {
      id: event.id,
      kind: 'farm',
      message: t(locale, 'ui.publicEvents.fencesUpdated'),
    }
  }
  return null
}

const collectPublicEventHighlightTargets = (
  events: readonly GameEvent[],
): PublicEventHighlightTargets => {
  const highlights = emptyPublicEventHighlightTargets()
  const seenActions = new Set<string>()
  const seenFarmTiles = new Set<string>()
  const seenFenceEdges = new Set<string>()
  const pushAction = (actionId: string | null | undefined) => {
    if (!actionId) return
    pushUnique(highlights.actionIds, seenActions, actionId, actionId)
  }
  const pushFarmTile = (target: PublicEventFarmTileHighlightTarget | null | undefined) => {
    if (!target) return
    pushUnique(highlights.farmTiles, seenFarmTiles, `${target.playerId}:${target.key}`, target)
  }
  const pushFenceEdge = (playerId: string | undefined, edgeId: string) => {
    if (!playerId || !edgeId) return
    pushUnique(highlights.fenceEdges, seenFenceEdges, `${playerId}:${edgeId}`, { playerId, edgeId })
  }

  for (const event of events) {
    if (event.type === 'action.revealed') {
      pushAction(event.actionId)
      continue
    }
    if (event.type === 'action.exclusiveUseSet' || event.type === 'action.exclusiveUseCleared') {
      pushAction(event.actionId)
      pushAction(event.sourceActionId)
      continue
    }
    if (event.type === 'worker.placed') {
      pushAction(event.spaceId)
      pushAction(event.sourceActionId)
      continue
    }
    if (event.type === 'action.accumulated') {
      if (Object.keys(positiveResources(event.resources)).length === 0) continue
      pushAction(event.spaceId)
      continue
    }
    if (event.type === 'resource.accumulated') {
      if (Object.keys(positiveResources(event.resources)).length === 0) continue
      if (event.to.kind === 'actionSpace') pushAction(event.to.spaceId)
      continue
    }
    if (event.type === 'resource.moved') {
      pushAction(actionIdFromLocation(event.from))
      pushAction(actionIdFromLocation(event.to))
      continue
    }
    if (event.type === 'resource.exchanged') {
      pushAction(actionIdFromLocation(event.paidFrom))
      pushAction(actionIdFromLocation(event.paidTo))
      pushAction(actionIdFromLocation(event.gainedFrom))
      pushAction(actionIdFromLocation(event.gainedTo))
      continue
    }
    if (event.type === 'resource.paid') {
      pushAction(event.sourceActionId)
      pushAction(actionIdFromLocation(event.to))
      for (const source of event.paymentSources ?? []) {
        pushAction(actionIdFromLocation(source.from))
      }
      continue
    }
    if (event.type === 'farm.fieldPlowed') {
      for (const field of event.fields) {
        pushFarmTile({ playerId: field.playerId, key: `${field.row}-${field.col}` })
      }
      continue
    }
    if (event.type === 'farm.roomBuilt') {
      for (const room of event.rooms) {
        pushFarmTile({ playerId: room.playerId, key: `${room.row}-${room.col}` })
      }
      continue
    }
    if (event.type === 'farm.stableBuilt') {
      for (const stable of event.stables) {
        if (stable.kind === 'special') continue
        pushFarmTile({ playerId: stable.playerId, key: `${stable.row}-${stable.col}` })
      }
      continue
    }
    if (event.type === 'farm.renovated') {
      for (const room of event.rooms) {
        pushFarmTile({ playerId: event.playerId, key: `${room.row}-${room.col}` })
      }
      continue
    }
    if (event.type === 'farm.sown') {
      for (const sow of event.sows) {
        pushFarmTile(farmTileFromLocation(sow.location))
      }
      continue
    }
    if (event.type === 'farm.cropAdded' || event.type === 'farm.cropRemoved') {
      for (const crop of event.crops) {
        pushFarmTile(farmTileFromLocation(crop.location))
      }
      continue
    }
    if (event.type === 'farm.fenceBuilt') {
      const playerId = event.targetPlayerId ?? event.actorPlayerId
      for (const edgeId of event.newFenceEdges ?? []) {
        pushFenceEdge(playerId, edgeId)
      }
      continue
    }
    if (event.type === 'farm.fruitTreesChanged') {
      const playerId = event.targetPlayerId ?? event.actorPlayerId
      if (playerId) for (const tree of event.trees) pushFarmTile({ playerId, key: `${tree.row}-${tree.col}` })
      continue
    }
    if (event.type === 'farm.canalsBuilt') {
      const playerId = event.targetPlayerId ?? event.actorPlayerId
      for (const edgeId of event.edges) pushFenceEdge(playerId, edgeId)
      continue
    }
    if (event.type === 'farm.canalsRerouted') {
      const playerId = event.targetPlayerId ?? event.actorPlayerId
      for (const edgeId of event.placed.length > 0 ? event.placed : event.removed) pushFenceEdge(playerId, edgeId)
    }
  }

  return highlights
}

const collectPublicEventResourceAnimations = (
  events: readonly GameEvent[],
): PublicEventResourceAnimation[] => {
  const animations: PublicEventResourceAnimation[] = []
  const seen = new Set<string>()
  for (const event of events) {
    if (event.type === 'resource.moved') {
      const from = endpointFromLocation(event.from)
      const to = endpointFromLocation(event.to)
      if (!from || !to) continue
      pushAnimation(animations, seen, {
        id: `${event.id}:move:0`,
        kind: 'move',
        resources: event.resources,
        from,
        to,
      })
      continue
    }
    if (event.type === 'resource.exchanged') {
      const paidFrom = endpointFromLocation(event.paidFrom)
      const paidTo = endpointFromLocation(event.paidTo)
      if (paidFrom && paidTo) {
        pushAnimation(animations, seen, {
          id: `${event.id}:exchange-paid:0`,
          kind: 'exchange',
          resources: event.paid,
          from: paidFrom,
          to: paidTo,
        })
      }
      const gainedFrom = endpointFromLocation(event.gainedFrom)
      const gainedTo = endpointFromLocation(event.gainedTo)
      if (gainedFrom && gainedTo) {
        pushAnimation(animations, seen, {
          id: `${event.id}:exchange-gained:0`,
          kind: 'exchange',
          resources: event.gained,
          from: gainedFrom,
          to: gainedTo,
        })
      }
      continue
    }
    if (event.type === 'resource.paid') {
      const to = endpointFromLocation(event.to) ?? { kind: 'supply' as const }
      const paymentSources = event.paymentSources ?? []
      if (paymentSources.length > 0) {
        paymentSources.forEach((source, index) => {
          const from = endpointFromLocation(source.from)
          if (!from) return
          pushAnimation(animations, seen, {
            id: `${event.id}:payment:${index}`,
            kind: 'payment',
            resources: source.resources,
            from,
            to,
          })
        })
        continue
      }
      if (!event.actorPlayerId) continue
      pushAnimation(animations, seen, {
        id: `${event.id}:payment:0`,
        kind: 'payment',
        resources: event.resources,
        from: { kind: 'playerResources', playerId: event.actorPlayerId },
        to,
      })
      continue
    }
    if (event.type === 'action.accumulated') {
      pushAnimation(animations, seen, {
        id: `${event.id}:accumulate:0`,
        kind: 'move',
        resources: event.resources,
        from: { kind: 'supply' },
        to: { kind: 'actionSpace', actionId: event.spaceId },
      })
      continue
    }
    if (event.type === 'resource.accumulated') {
      if (event.to.kind !== 'actionSpace') continue
      pushAnimation(animations, seen, {
        id: `${event.id}:accumulate:0`,
        kind: 'move',
        resources: event.resources,
        from: { kind: 'supply' },
        to: { kind: 'actionSpace', actionId: event.to.spaceId },
      })
    }
  }
  return animations
}

const collectPublicEventCardPassAnimations = (
  events: readonly GameEvent[],
): PublicEventCardPassAnimation[] => {
  const animations: PublicEventCardPassAnimation[] = []
  const seen = new Set<string>()
  for (const event of events) {
    if (event.type !== 'card.passed') continue
    pushUnique(animations, seen, event.id, {
      id: `${event.id}:card-pass:0`,
      eventId: event.id,
      cardId: event.cardId,
      fromPlayerId: event.fromPlayerId,
      toPlayerId: event.toPlayerId,
    })
  }
  return animations
}

const collectPublicEventNotifications = (
  events: readonly GameEvent[],
  locale: Locale,
  idPrefix = '',
  playerNames: PlayerNames = {},
): PublicEventNotification[] => {
  const notifications: PublicEventNotification[] = []
  const seen = new Set<string>()
  for (const event of events) {
    const key = event.id || String(event.seq)
    if (seen.has(key)) continue
    seen.add(key)
    const notification = messageForPublicEvent(event, locale, playerNames)
    if (!notification) continue
    notifications.push({
      ...notification,
      id: idPrefix ? `${idPrefix}:${notification.id}` : notification.id,
    })
  }
  return notifications
}

const namespacePublicEventResourceAnimations = (
  animations: readonly PublicEventResourceAnimation[],
  idPrefix: string,
): PublicEventResourceAnimation[] => (
  idPrefix
    ? animations.map((animation) => ({ ...animation, id: `${idPrefix}:${animation.id}` }))
    : [...animations]
)

const namespacePublicEventCardPassAnimations = (
  animations: readonly PublicEventCardPassAnimation[],
  idPrefix: string,
): PublicEventCardPassAnimation[] => (
  idPrefix
    ? animations.map((animation) => ({ ...animation, id: `${idPrefix}:${animation.id}` }))
    : [...animations]
)

export const collectPublicEventFeedback = (
  events: readonly GameEvent[],
  locale: Locale,
  idPrefix = '',
  playerNames: PlayerNames = {},
): PublicEventFeedback => ({
  notifications: collectPublicEventNotifications(events, locale, idPrefix, playerNames),
  highlights: collectPublicEventHighlightTargets(events),
  resourceAnimations: namespacePublicEventResourceAnimations(
    collectPublicEventResourceAnimations(events),
    idPrefix,
  ),
  cardPassAnimations: namespacePublicEventCardPassAnimations(
    collectPublicEventCardPassAnimations(events),
    idPrefix,
  ),
})

export type PublicEventOccurrenceCursor = ReadonlySet<string>

const occurrenceKey = (event: GameEvent): string => event.occurrenceId ?? `${event.id}:${event.seq}`

export const publicEventOccurrenceCursorFor = (
  events: readonly GameEvent[] = [],
  previous: PublicEventOccurrenceCursor = new Set(),
): PublicEventOccurrenceCursor => new Set([...previous, ...events.map(occurrenceKey)])

export const collectUnseenPublicEventFeedback = (
  events: readonly GameEvent[],
  cursor: PublicEventOccurrenceCursor | null,
  locale: Locale,
  idPrefix = '',
  playerNames: PlayerNames = {},
): PublicEventFeedback & { nextCursor: PublicEventOccurrenceCursor } => {
  const seen = new Set(cursor ?? [])
  const unseen = events.filter(event => {
    const key = occurrenceKey(event)
    if (seen.has(key)) return false
    seen.add(key)
    return cursor !== null
  })
  const cueEvents = unseen.map(event => ({ ...event, id: event.occurrenceId ?? event.id }))
  return { ...collectPublicEventFeedback(cueEvents, locale, idPrefix, playerNames), nextCursor: seen }
}

export const maxPublicEventSeq = (events?: readonly { seq: number }[]): number =>
  events?.reduce((max, event) => Math.max(max, event.seq), 0) ?? 0

export const collectNewPublicEventFeedback = (
  events: readonly GameEvent[],
  lastSeenSeq: number | null,
  locale: Locale,
  idPrefix = '',
  playerNames: PlayerNames = {},
): PublicEventFeedbackBatch => {
  const maxSeq = maxPublicEventSeq(events)
  if (lastSeenSeq === null || maxSeq < lastSeenSeq) {
    return {
      notifications: [],
      highlights: emptyPublicEventHighlightTargets(),
      resourceAnimations: [],
      cardPassAnimations: [],
      nextCursor: maxSeq,
    }
  }
  const nextEvents = events.filter((event) => event.seq > lastSeenSeq)
  return {
    ...collectPublicEventFeedback(nextEvents, locale, idPrefix, playerNames),
    nextCursor: maxSeq,
  }
}
