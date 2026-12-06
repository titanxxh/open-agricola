import type { RoomAccess } from '../../shared/contract/room-access'

export function parseDraftParamsFromQuery(
  search: string,
): { draftMode: 'simultaneous'; draftPoolSize?: number } | undefined {
  const params = new URLSearchParams(search)
  if (params.get('draftMode') !== 'simultaneous') return undefined
  const raw = params.get('draftPoolSize')
  const parsed = raw != null ? Number(raw) : NaN
  if (Number.isInteger(parsed) && parsed >= 7 && parsed <= 10) {
    return { draftMode: 'simultaneous', draftPoolSize: parsed }
  }
  return { draftMode: 'simultaneous' }
}

export const isHotseatSetupQuery = (search: string): boolean =>
  new URLSearchParams(search).get('hotseat') === '1'

export function parseRoomAccessFromQuery(search: string): RoomAccess | undefined {
  const params = new URLSearchParams(search)
  if (params.get('roomAccess') !== 'invited') return undefined
  return { kind: 'invited', invitedUserIds: params.get('invitedUserIds')?.split(',').filter(Boolean) ?? [] }
}

export function assertSupportedSetupQuery(search: string): void {
  const params = new URLSearchParams(search)
  if (['teamConfig', 'team', 'multihand', 'cooperationRules'].some(key => params.has(key))) {
    throw new Error('Unsupported game configuration')
  }
}
