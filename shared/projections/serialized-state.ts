import { draftSeatProgress } from './draft-progress'
import { migrateLegacyDraft } from '../draft/legacy-draft'
import { inheritHistoryRecordIdentity } from './history-record-identity'
import { isGuestWorkerId } from '../domain/guest-id'
import type { CardStates, PlayerState, LogEntry } from '../contract/types'
import type { GameEvent, PublicEventArchivePacket } from '../contract/events'
import type { ClientInteractionState, PublicEventCancellation } from '../contract/protocol/game'
import type { SerializedGameState, SerializedParentSelectionCandidates, SerializedParentSelectionSubmission, SerializedParentSelectionState } from '../session/serialization'

const hiddenHandCardIdsByPlayer = (
  players: readonly PlayerState[],
  visiblePlayerIds: readonly string[],
): Map<string, Set<string>> => {
  const hidden = new Map<string, Set<string>>()
  for (const player of players) {
    if (visiblePlayerIds.includes(player.id)) continue
    const cardIds = [...(player.minorHand ?? []), ...(player.occupationHand ?? [])]
      .filter((cardId) => cardId !== '?')
    if (cardIds.length > 0) hidden.set(player.id, new Set(cardIds))
  }
  return hidden
}

const projectPrivateCardStates = (
  cardStates: CardStates,
  owner: boolean,
): CardStates => {
  if (!owner) return {}
  return Object.fromEntries(Object.entries(cardStates).flatMap(([cardId, state]) =>
    state.privateData ? [[cardId, { privateData: structuredClone(state.privateData) }]] : [],
  ))
}

const hiddenHandCardEventTarget = (event: GameEvent): { playerId: string; cardId: string } | null => {
  switch (event.type) {
    case 'card.stateChanged':
    case 'card.infoboxChanged':
    case 'card.resourcePairsStored':
      return { playerId: event.targetPlayerId, cardId: event.cardId }
    case 'card.stackChanged':
      return event.targetPlayerId ? { playerId: event.targetPlayerId, cardId: event.cardId } : null
    default:
      return null
  }
}

const hiddenHandCardSourceTargets = (event: GameEvent): Array<{ playerId?: string; cardId: string }> => {
  const playerId = event.actorPlayerId ?? event.targetPlayerId
  const cardIds = [
    event.sourceCardId,
    event.trigger?.cardId,
    event.type === 'card.triggered' ? event.cardId : undefined,
  ]
  return cardIds
    .filter((cardId): cardId is string => typeof cardId === 'string' && cardId.length > 0)
    .map((cardId) => ({ playerId, cardId }))
}

const hasHiddenHandCardId = (
  cardId: string,
  hiddenCardIds: ReadonlyMap<string, ReadonlySet<string>>,
): boolean => {
  for (const playerHiddenCardIds of hiddenCardIds.values()) {
    if (playerHiddenCardIds.has(cardId)) return true
  }
  return false
}

export const filterHiddenHandInteractionSource = (
  interaction: ClientInteractionState,
  players: readonly PlayerState[],
  visiblePlayerIds: readonly string[],
): ClientInteractionState => {
  if (interaction.stateId !== 'wait' || interaction.request.kind !== 'private-prompt') return interaction
  const hiddenCardIds = hiddenHandCardIdsByPlayer(players, visiblePlayerIds)
  if (![interaction.sourceCard, interaction.request.sourceCard].some(source =>
    source !== undefined && hasHiddenHandCardId(source, hiddenCardIds),
  )) return interaction
  const { sourceCard: _sourceCard, promptKey: _promptKey, ...outer } = interaction
  const { sourceCard: _requestSource, promptKey: _requestPromptKey, ...request } = interaction.request
  return { ...outer, request, allowedCommands: [], anytimeActions: [] }
}

const logParamContainsHiddenHandCard = (
  value: unknown,
  hiddenCardIds: ReadonlyMap<string, ReadonlySet<string>>,
): boolean => {
  if (typeof value === 'string') return hasHiddenHandCardId(value, hiddenCardIds)
  if (Array.isArray(value)) return value.some((entry) => logParamContainsHiddenHandCard(entry, hiddenCardIds))
  return false
}

const isHiddenHandCardLogEntry = (
  entry: LogEntry,
  hiddenCardIds: ReadonlyMap<string, ReadonlySet<string>>,
): boolean => {
  if (entry.key === 'log.guestGranted' || entry.key === 'log.guestVoided') return false
  if (!entry.params) return false
  return Object.entries(entry.params).some(([key, value]) =>
    key.toLowerCase().includes('card') && logParamContainsHiddenHandCard(value, hiddenCardIds)
  )
}

const filterHiddenHandLog = (
  log: readonly LogEntry[],
  hiddenCardIds: ReadonlyMap<string, ReadonlySet<string>>,
): LogEntry[] =>
  log.filter((entry) => !isHiddenHandCardLogEntry(entry, hiddenCardIds))

const isHiddenHandCardEvent = (
  event: GameEvent,
  hiddenCardIds: ReadonlyMap<string, ReadonlySet<string>>,
): boolean => {
  if (event.type === 'guest.granted' || event.type === 'guest.voided'
    || (event.type === 'worker.placed' && isGuestWorkerId(event.workerId))
    || (event.type === 'actionSpace.useStarted' && event.newPlacement && isGuestWorkerId(event.personUse?.workerId))) return false
  const target = hiddenHandCardEventTarget(event)
  if (target && (hiddenCardIds.get(target.playerId)?.has(target.cardId) ?? false)) return true
  return hiddenHandCardSourceTargets(event).some((target) =>
    target.playerId
      ? hiddenCardIds.get(target.playerId)?.has(target.cardId) ?? false
      : hasHiddenHandCardId(target.cardId, hiddenCardIds)
  )
}

type HiddenHandEventRefs = {
  currentEventKeys: ReadonlySet<string>
  hiddenCanceledPacketSeqsByKey: ReadonlyMap<string, readonly number[]>
  allCanceledPacketSeqsByKey: ReadonlyMap<string, readonly number[]>
  hasHiddenEvents: boolean
}

type PublicEventCanceledPacket = Extract<PublicEventArchivePacket, { type: 'publicEvents.canceled' }>

type HiddenHandVisibility = {
  base: SerializedGameState
  hiddenCardIds: ReadonlyMap<string, ReadonlySet<string>>
  hiddenRefs: HiddenHandEventRefs
}

const eventRefKey = (id: string, seq: number): string => `${id}\u0000${seq}`

const gameEventRefKey = (event: GameEvent): string => eventRefKey(event.id, event.seq)

const pushPacketSeq = (map: Map<string, number[]>, key: string, packetSeq: number): void => {
  const existing = map.get(key)
  if (existing) {
    existing.push(packetSeq)
    return
  }
  map.set(key, [packetSeq])
}

const previousPacketSeq = (packetSeqs: readonly number[] | undefined, beforePacketSeq: number): number =>
  packetSeqs?.reduce((maxSeq, packetSeq) =>
    packetSeq < beforePacketSeq ? Math.max(maxSeq, packetSeq) : maxSeq, 0) ?? 0

const lastPacketSeq = (packetSeqs: readonly number[] | undefined): number =>
  packetSeqs?.reduce((maxSeq, packetSeq) => Math.max(maxSeq, packetSeq), 0) ?? 0

const createHiddenHandEventRefs = (
  base: SerializedGameState,
  hiddenCardIds: ReadonlyMap<string, ReadonlySet<string>>,
): HiddenHandEventRefs => {
  const currentEventKeys = new Set(
    base.events
      .filter((event) => isHiddenHandCardEvent(event, hiddenCardIds))
      .map(gameEventRefKey),
  )
  const hiddenCanceledPacketSeqsByKey = new Map<string, number[]>()
  const allCanceledPacketSeqsByKey = new Map<string, number[]>()
  for (const packet of base.publicEventArchive) {
    if (packet.type !== 'publicEvents.canceled') continue
    for (const event of packet.canceledEvents) {
      const key = gameEventRefKey(event)
      pushPacketSeq(allCanceledPacketSeqsByKey, key, packet.packetSeq)
      if (isHiddenHandCardEvent(event, hiddenCardIds)) {
        pushPacketSeq(hiddenCanceledPacketSeqsByKey, key, packet.packetSeq)
      }
    }
  }
  return {
    currentEventKeys,
    hiddenCanceledPacketSeqsByKey,
    allCanceledPacketSeqsByKey,
    hasHiddenEvents: currentEventKeys.size > 0 || hiddenCanceledPacketSeqsByKey.size > 0,
  }
}

const isHiddenCurrentEvent = (event: GameEvent, hiddenRefs: HiddenHandEventRefs): boolean =>
  hiddenRefs.currentEventKeys.has(gameEventRefKey(event))

const isHiddenCanceledEvent = (
  event: GameEvent,
  packetSeq: number,
  hiddenRefs: HiddenHandEventRefs,
): boolean =>
  hiddenRefs.hiddenCanceledPacketSeqsByKey.get(gameEventRefKey(event))?.includes(packetSeq) ?? false

const isHiddenCommittedArchiveEntry = (
  id: string,
  seq: number,
  packetSeq: number,
  hiddenRefs: HiddenHandEventRefs,
): boolean => {
  const key = eventRefKey(id, seq)
  const allCanceledPacketSeqs = hiddenRefs.allCanceledPacketSeqsByKey.get(key)
  if (hiddenRefs.currentEventKeys.has(key) && packetSeq > lastPacketSeq(allCanceledPacketSeqs)) {
    return true
  }
  return hiddenRefs.hiddenCanceledPacketSeqsByKey.get(key)?.some((hiddenCanceledPacketSeq) => {
    const previousCanceledPacketSeq = previousPacketSeq(allCanceledPacketSeqs, hiddenCanceledPacketSeq)
    return packetSeq > previousCanceledPacketSeq && packetSeq < hiddenCanceledPacketSeq
  }) ?? false
}

const countVisibleEvents = (
  events: readonly GameEvent[],
  hiddenRefs: HiddenHandEventRefs,
): number[] => {
  const visibleSeqs: number[] = []
  let count = 0
  for (const event of events) {
    if (!isHiddenCurrentEvent(event, hiddenRefs)) count += 1
    visibleSeqs[event.seq] = count
  }
  return visibleSeqs
}

const visibleSeqAt = (visibleSeqs: readonly number[], originalSeq: number): number => {
  let seq = originalSeq
  while (seq > 0 && visibleSeqs[seq] === undefined) seq -= 1
  return visibleSeqs[seq] ?? 0
}

const createHiddenHandVisibility = (
  base: SerializedGameState,
  visiblePlayerIds: readonly string[],
): HiddenHandVisibility => {
  const hiddenCardIds = hiddenHandCardIdsByPlayer(base.players, visiblePlayerIds)
  const hiddenRefs = createHiddenHandEventRefs(base, hiddenCardIds)
  return { base, hiddenCardIds, hiddenRefs }
}

const maskParentCandidates = (
  candidates: SerializedParentSelectionCandidates,
): SerializedParentSelectionCandidates => ({
  mother: Array(candidates.mother.length).fill('?'),
  father: Array(candidates.father.length).fill('?'),
})

const maskParentSubmission = (
  submission: SerializedParentSelectionSubmission | null,
): SerializedParentSelectionSubmission | null =>
  submission
    ? { mother: '?', father: '?' }
    : null

const filterParentSelectionForPlayer = (
  parentSelection: SerializedParentSelectionState | null,
  visiblePlayerIds: readonly string[],
): SerializedParentSelectionState | null => {
  if (!parentSelection) return null
  return {
    candidates: Object.fromEntries(
      Object.entries(parentSelection.candidates).map(([pid, candidates]) => [
        pid,
        visiblePlayerIds.includes(pid) ? candidates : maskParentCandidates(candidates),
      ]),
    ),
    submissions: Object.fromEntries(
      Object.entries(parentSelection.submissions).map(([pid, submission]) => [
        pid,
        visiblePlayerIds.includes(pid) ? submission : maskParentSubmission(submission),
      ]),
    ),
  }
}

const renumberEventRef = <T extends { id: string; seq: number }>(ref: T, seq: number): T =>
  seq === ref.seq ? ref : { ...ref, id: ref.id === String(ref.seq) ? String(seq) : ref.id, seq }

const renumberEvent = (event: GameEvent, seq: number): GameEvent =>
  inheritHistoryRecordIdentity(event, renumberEventRef(event, seq))

const filterHiddenHandEvents = (
  events: readonly GameEvent[],
  hiddenRefs: HiddenHandEventRefs,
): GameEvent[] => {
  const visible = events.filter((event) => !isHiddenCurrentEvent(event, hiddenRefs))
  return hiddenRefs.hasHiddenEvents ? visible.map((event, index) => renumberEvent(event, index + 1)) : visible
}

const hasUnchangedArchiveFields = (packet: PublicEventArchivePacket): boolean => {
  if (packet.type === 'publicEvents.committed') {
    const length = packet.eventIds.length
    if (length === 0 || packet.eventSeqs.length !== length ||
      packet.firstEventSeq !== packet.eventSeqs[0] || packet.lastEventSeq !== packet.eventSeqs[length - 1]) return false
    for (let index = 0; index < length; index += 1) {
      if (!Object.hasOwn(packet.eventIds, index) || !Object.hasOwn(packet.eventSeqs, index)) return false
    }
    return true
  }
  const length = packet.canceledEvents.length
  if (length === 0 || packet.canceledEventIds.length !== length || packet.canceledSeqs.length !== length) return false
  for (let index = 0; index < length; index += 1) {
    const event = packet.canceledEvents[index]
    if (!event || packet.canceledEventIds[index] !== event.id || packet.canceledSeqs[index] !== event.seq) return false
  }
  return true
}

const filterHiddenHandArchive = (
  { events, publicEventArchive }: Pick<SerializedGameState, 'events' | 'publicEventArchive'>,
  hiddenRefs: HiddenHandEventRefs,
): Map<PublicEventArchivePacket, PublicEventArchivePacket> => {
  const filtered = new Map<PublicEventArchivePacket, PublicEventArchivePacket>()
  const visibleSeqs = hiddenRefs.hasHiddenEvents ? countVisibleEvents(events, hiddenRefs) : null
  for (const packet of publicEventArchive) {
    if (!visibleSeqs && hasUnchangedArchiveFields(packet)) {
      filtered.set(packet, packet)
      continue
    }
    const packetSeq = filtered.size + 1
    const envelope = visibleSeqs ? { id: String(packetSeq), packetSeq } : {}
    if (packet.type === 'publicEvents.committed') {
      const visible = packet.eventIds.flatMap((id, index) => {
        const seq = packet.eventSeqs[index]!
        const hidden = isHiddenCommittedArchiveEntry(id, seq, packet.packetSeq, hiddenRefs)
        if (visibleSeqs) visibleSeqs[seq] = visibleSeqAt(visibleSeqs, seq - 1) + (hidden ? 0 : 1)
        return hidden ? [] : [renumberEventRef({ id, seq }, visibleSeqs?.[seq] ?? seq)]
      })
      if (visible.length === 0) continue
      const eventSeqs = visible.map((event) => event.seq)
      filtered.set(packet, inheritHistoryRecordIdentity(packet, {
        ...packet,
        ...envelope,
        eventIds: visible.map((event) => event.id),
        eventSeqs,
        firstEventSeq: eventSeqs[0]!,
        lastEventSeq: eventSeqs[eventSeqs.length - 1]!,
      }))
      continue
    }
    const visible = packet.canceledEvents
      .filter((event) => !isHiddenCanceledEvent(event, packet.packetSeq, hiddenRefs))
    if (visible.length === 0) continue
    const nextMaxSeq = visibleSeqs ? visibleSeqAt(visibleSeqs, packet.nextMaxSeq) : packet.nextMaxSeq
    const canceledEvents = visibleSeqs
      ? visible.map((event, index) => renumberEvent(event, nextMaxSeq + index + 1))
      : visible
    filtered.set(packet, inheritHistoryRecordIdentity(packet, {
      ...packet,
      ...envelope,
      previousMaxSeq: visibleSeqs ? nextMaxSeq + visible.length : packet.previousMaxSeq,
      nextMaxSeq,
      canceledEvents,
      canceledEventIds: canceledEvents.map((event) => event.id),
      canceledSeqs: canceledEvents.map((event) => event.seq),
    }))
  }
  return filtered
}

const arraysEqual = <T>(left: readonly T[], right: readonly T[]): boolean =>
  left.length === right.length && left.every((value, index) => value === right[index])

const cancellationMatchesPacket = (
  cancellation: PublicEventCancellation,
  packet: PublicEventCanceledPacket,
): boolean =>
  packet.reason === cancellation.reason &&
  packet.previousMaxSeq === cancellation.previousMaxSeq &&
  packet.nextMaxSeq === cancellation.nextMaxSeq &&
  arraysEqual(packet.canceledEventIds, cancellation.canceledEventIds) &&
  arraysEqual(packet.canceledSeqs, cancellation.canceledSeqs)

const findCancellationPacket = (
  archive: readonly PublicEventArchivePacket[],
  cancellation: PublicEventCancellation,
): PublicEventCanceledPacket | null => {
  for (let index = archive.length - 1; index >= 0; index -= 1) {
    const packet = archive[index]!
    if (packet.type === 'publicEvents.canceled' && cancellationMatchesPacket(cancellation, packet)) {
      return packet
    }
  }
  return null
}

export const filterSerializedCancellationsForPlayer = (
  baseState: SerializedGameState,
  visiblePlayerIds: readonly string[],
  cancellations: readonly PublicEventCancellation[] | undefined,
): PublicEventCancellation[] | undefined => {
  if (!cancellations?.length) return undefined
  const { base, hiddenRefs } = createHiddenHandVisibility(baseState, visiblePlayerIds)
  if (!hiddenRefs.hasHiddenEvents) return [...cancellations]
  const archive = filterHiddenHandArchive(base, hiddenRefs)
  const filtered = cancellations.flatMap((cancellation) => {
    const packet = findCancellationPacket(base.publicEventArchive, cancellation)
    const visible = packet && archive.get(packet)
    if (visible?.type !== 'publicEvents.canceled') return []
    const { reason, previousMaxSeq, nextMaxSeq, canceledEventIds, canceledSeqs } = visible
    return [{ reason, previousMaxSeq, nextMaxSeq, canceledEventIds, canceledSeqs }]
  })
  return filtered.length > 0 ? filtered : undefined
}

const maskDraftPoolForViewer = (
  pool: { occ: string[]; minor: string[] },
  visible: boolean,
) => visible
  ? pool
  : {
      occ: Array(pool.occ.length).fill('?'),
      minor: Array(pool.minor.length).fill('?'),
    }

export type ViewerProjectionOptions = {
  revealRoundCards?: boolean
}

export const filterSerializedStateForPlayer = (
  base: SerializedGameState,
  visiblePlayerIds: readonly string[],
  options: ViewerProjectionOptions = {},
): SerializedGameState => {
  const migratedDraft = migrateLegacyDraft(base.draft)
  if (migratedDraft) base = { ...base, draft: migratedDraft }
  if (base.players.length === 1 && base.farmersOfTheMoor) {
    const { soloRetentionPaid, ...moor } = base.farmersOfTheMoor
    const draw = moor.specialActionCards.filter(card => card.location.kind === 'solo-draw')
      .sort((a, b) => (a.location.kind === 'solo-draw' ? a.location.order : 0) - (b.location.kind === 'solo-draw' ? b.location.order : 0))
    const visible = moor.specialActionCards.filter(card => card.location.kind !== 'solo-draw')
    const ids = new Set(visible.map(card => card.id))
    base = { ...base, farmersOfTheMoor: { ...moor, specialActionCards: visible,
      soloSupply: { drawCount: draw.length, nextCardActions: draw[0]?.actions ?? [], retentionPaid: soloRetentionPaid === true } },
      players: base.players.map(player => ({ ...player, moorSpecialActionAvailability:
        Object.fromEntries(Object.entries(player.moorSpecialActionAvailability).filter(([id]) => ids.has(id))) })) }
  }
  const { hiddenCardIds, hiddenRefs } = createHiddenHandVisibility(
    base,
    visiblePlayerIds,
  )
  const hiddenDraftHistoryCardIds = new Map(
    base.players
      .filter((player) => !visiblePlayerIds.includes(player.id))
      .map((player) => [
        player.id,
        new Set([
          ...(hiddenCardIds.get(player.id) ?? []),
          ...(base.draft?.stages ?? []).flatMap(stage => {
            const seat = stage.seats[player.id]
            return seat ? [seat.kept, ...Object.values(seat.inbox)].flatMap(pool => [...pool.occ, ...pool.minor]) : []
          }),
        ].filter((cardId) => cardId !== '?')),
      ]),
  )
  const filteredPlayers = base.players.map((p) => {
    const { lastDraftSubmission: _lastDraftSubmission, ...visiblePlayer } = p
    const cardStates = projectPrivateCardStates(p.cardStates, visiblePlayerIds.includes(p.id))
    const cardStatePresentation = Object.fromEntries(Object.entries(p.cardStatePresentation ?? {}).filter(([id]) =>
      !hiddenCardIds.get(p.id)?.has(id),
    ))
    visiblePlayer.scheduledEffects = (p.scheduledEffects ?? []).filter(({ sourceCard, description }) =>
      !hiddenCardIds.get(p.id)?.has(sourceCard)
      || (description.kind === 'action' && description.effectPreview?.kind === 'timedOperation'
        && description.effectPreview.operation === 'receive-guest'),
    )
    return visiblePlayerIds.includes(p.id)
      ? { ...visiblePlayer, cardStates, cardStatePresentation }
      : {
          ...visiblePlayer,
          occupationHand: Array(p.occupationHand.length).fill('?'),
          minorHand: Array(p.minorHand.length).fill('?'),
          cardStates,
          cardStatePresentation,
          stats: {
            ...p.stats,
            draftDiscarded: base.gameOver ? p.stats.draftDiscarded : [],
            draftHistory: p.stats.draftHistory.map((entry) =>
              hiddenDraftHistoryCardIds.get(p.id)?.has(entry.cardId)
                ? { ...entry, cardId: '?' }
                : entry),
          },
        }
  })
  const filteredDraft = !base.draft
    ? base.draft
    : {
        mode: base.draft.mode,
        seatOrder: base.draft.seatOrder,
        lastManualPickerId: base.draft.lastManualPickerId,
        stages: base.draft.stages.map((stage, stageIndex) => ({
          kind: stage.kind,
          poolSize: stage.poolSize,
          totalRounds: stage.totalRounds,
          seats: Object.fromEntries(Object.entries(stage.seats).map(([pid, seat]) => {
            const progress = draftSeatProgress(base.draft!, pid)
            return [pid, {
              kept: maskDraftPoolForViewer(seat.kept, visiblePlayerIds.includes(pid)),
              inbox: Object.fromEntries(Object.entries(seat.inbox).map(([round, pool]) => [round,
                maskDraftPoolForViewer(pool, visiblePlayerIds.includes(pid) && progress.kind === 'selecting'
                  && progress.stageIndex === stageIndex && progress.round === Number(round)),
              ])),
            }]
          })),
        })),
      }
  const filteredOrdinaryCardDecks = {
    occupation: Array(base.ordinaryCardDecks.occupation.length).fill('?'),
    minor: Array(base.ordinaryCardDecks.minor.length).fill('?'),
  }
  const filteredOrdinaryCardDrawChoices = Object.fromEntries(
    Object.entries(base.ordinaryCardDrawChoices).map(([id, choice]) => [
      id,
      visiblePlayerIds.includes(choice.playerId)
        ? choice
        : {
            ...choice,
            candidates: Array(choice.candidates.length).fill('?'),
          },
    ]),
  )
  const filteredEvents = filterHiddenHandEvents(base.events, hiddenRefs)
  const filteredPublicEventArchive = [...filterHiddenHandArchive(base, hiddenRefs).values()]
  const revealedByEffect = new Set(base.events.flatMap((event) =>
    event.type === 'action.revealed' && base.roundActionOrder[event.roundSlot - 1] === event.actionId
      ? [event.roundSlot]
      : []))
  const isRevealed = (round: number): boolean =>
    (base.phase === 'playing' && round <= base.round) || revealedByEffect.has(round)
  const { gameSeed: _gameSeed, ...withoutSeed } = base
  return {
    ...withoutSeed,
    ...(options.revealRoundCards
      ? {}
      : {
          roundActionOrder: base.roundActionOrder.map((actionId, index) =>
            isRevealed(index + 1) ? actionId : null),
          futureMeeples: base.futureMeeples.map((meeple) =>
            isRevealed(meeple.round) ? meeple : { ...meeple, actionId: null }),
        }),
    nextEventSeq: hiddenRefs.hasHiddenEvents ? filteredEvents.length + 1 : base.nextEventSeq,
    nextPublicEventArchivePacketSeq: hiddenRefs.hasHiddenEvents
      ? filteredPublicEventArchive.length + 1
      : base.nextPublicEventArchivePacketSeq,
    players: filteredPlayers,
    events: filteredEvents,
    publicEventArchive: filteredPublicEventArchive,
    log: filterHiddenHandLog(base.log, hiddenCardIds),
    draft: filteredDraft,
    ...(base.soloHandSelection !== undefined ? { soloHandSelection: base.soloHandSelection && visiblePlayerIds.includes(base.soloHandSelection.playerId) ? base.soloHandSelection : null } : {}),
    parentSelection: base.phase === 'solo-hand-selection' ? null : filterParentSelectionForPlayer(base.parentSelection, visiblePlayerIds),
    ordinaryCardDecks: filteredOrdinaryCardDecks,
    ...(base.irrigationMinorDeck ? { irrigationMinorDeck: Array(base.irrigationMinorDeck.length).fill('?') } : {}),
    ordinaryCardDrawChoices: filteredOrdinaryCardDrawChoices,
    engineStack: { frames: [] },
  }
}
