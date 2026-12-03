import type { LogEntry } from '../contract/types'
import type { ReplayGameState, ReplayParticipant } from '../contract/protocol/replay.ts'

const SEATS = /^@seats:(\d+(?:,\d+)*)$/
const SHARED_NAME = 'Deleted player'

const seatPlaceholder = (seats: readonly number[]): string => `@seats:${seats.join(',')}`

const logNameIdKeys = [
  ['player', 'playerId'],
  ['playerName', 'playerId'],
  ['fromPlayer', 'fromPlayerId'],
  ['toPlayer', 'toPlayerId'],
] as const

/** Further params that hold a name, such as the owner of a cooperative build. */
const referencedNameKeys = (entry: LogEntry): string[] =>
  Object.keys(entry.playerRefs ?? {}).filter((key) => !logNameIdKeys.some(([known]) => known === key))

const logPlayerId = (
  entry: LogEntry,
  key: typeof logNameIdKeys[number][0],
  idKey: typeof logNameIdKeys[number][1],
): string | undefined => {
  const referenced = entry.playerRefs?.[key]
  if (referenced !== undefined) return referenced
  const param = entry.params?.[idKey]
  if (typeof param === 'string') return param
  return idKey === 'playerId' ? entry.playerId : undefined
}

type NameFields = {
  /** Replaces one name; `playerId` is its identity when the Frame records one. */
  name: (name: string | undefined, playerId: string | undefined) => string | undefined
  logEntry: (entry: LogEntry, project: () => LogEntry) => LogEntry
}

/** Projects each entry once; `entries` holds what is already done. */
const remember = (entries: WeakMap<LogEntry, LogEntry>): NameFields['logEntry'] => (entry, project) => {
  let projected = entries.get(entry)
  if (!projected) {
    projected = project()
    entries.set(entry, projected)
  }
  return projected
}

/** Visits every place where a Frame holds a player name. Unchanged parts are shared with the input. */
const projectNames = (frame: ReplayGameState, fields: NameFields): ReplayGameState => {
  const zones = (values: ReplayGameState['players'][number]['playedCardAnimalZones']) =>
    values.map((zone) => {
      const displayOwnerName = fields.name(zone.displayOwnerName, zone.ownerPlayerId)
      return displayOwnerName === zone.displayOwnerName ? zone : { ...zone, displayOwnerName }
    })
  return {
    ...frame,
    players: frame.players.map((player) => ({
      ...player,
      name: fields.name(player.name, player.id) ?? player.name,
      ...(player.playedCardAnimalZones ? { playedCardAnimalZones: zones(player.playedCardAnimalZones) } : {}),
      ...(player.farmCardAnimalZones ? { farmCardAnimalZones: zones(player.farmCardAnimalZones) } : {}),
      ...(player.borrowedPlayedCardAnimalZones
        ? { borrowedPlayedCardAnimalZones: zones(player.borrowedPlayedCardAnimalZones) }
        : {}),
    })),
    ...(frame.log
      ? {
          log: frame.log.map((entry) => fields.logEntry(entry, () => {
            if (!entry.params) return entry
            const params = { ...entry.params }
            for (const [key, idKey] of logNameIdKeys) {
              const value = params[key]
              if (typeof value === 'string') params[key] = fields.name(value, logPlayerId(entry, key, idKey))
            }
            for (const key of referencedNameKeys(entry)) {
              const value = params[key]
              if (typeof value === 'string') params[key] = fields.name(value, entry.playerRefs?.[key])
            }
            return { ...entry, params }
          })),
        }
      : {}),
    ...(frame.scores
      ? {
          scores: frame.scores.map((score) => ({
            ...score,
            playerName: fields.name(score.playerName, score.playerId) ?? score.playerName,
          })),
        }
      : {}),
  }
}

/**
 * Replaces names with seat placeholders. A name without an identity becomes the
 * group of all seats that use it. Projected log entries are remembered, so
 * consecutive Frames keep sharing them.
 */
export const createReplayNameRemover = (): ((frame: ReplayGameState) => ReplayGameState) => {
  let identity = ''
  let entries = new WeakMap<LogEntry, LogEntry>()
  return (frame) => {
    const byId = new Map<string, number>()
    const byName = new Map<string, number[]>()
    frame.players.forEach((player, seat) => {
      byId.set(player.id, seat)
      byName.set(player.name, [...byName.get(player.name) ?? [], seat])
    })
    const nextIdentity = JSON.stringify(frame.players.map((player) => [player.id, player.name]))
    if (nextIdentity !== identity) {
      identity = nextIdentity
      entries = new WeakMap()
    }
    const name: NameFields['name'] = (value, playerId) => {
      const seat = playerId === undefined ? undefined : byId.get(playerId)
      if (seat !== undefined) return seatPlaceholder([seat])
      const seats = value === undefined ? undefined : byName.get(value)
      return seats ? seatPlaceholder(seats) : value
    }
    return projectNames(frame, {
      name,
      logEntry: remember(entries),
    })
  }
}

/**
 * Puts the manifest's names back. Seats sharing one name at recording time
 * resolve like the v1 Replay: their common current name, otherwise a neutral one.
 */
export const createReplayNameResolver = (
  participants: readonly ReplayParticipant[],
): ((frame: ReplayGameState) => ReplayGameState) => {
  const names = new Map(participants.map((participant) => [participant.playerIndex, participant]))
  const entries = new WeakMap<LogEntry, LogEntry>()
  const name: NameFields['name'] = (value) => {
    const match = value === undefined ? null : SEATS.exec(value)
    if (!match) return value
    const current = new Set(match[1]!.split(',').map((seat) =>
      names.get(Number(seat))?.displayName ?? `Player ${Number(seat) + 1}`))
    return current.size === 1 ? [...current][0] : SHARED_NAME
  }
  return (frame) => {
    const resolved = projectNames(frame, {
      name,
      logEntry: remember(entries),
    })
    return {
      ...resolved,
      players: resolved.players.map((player, seat) =>
        player.nameIsDefault && names.get(seat)?.nameIsDefault !== true
          ? { ...player, nameIsDefault: false }
          : player),
    }
  }
}
