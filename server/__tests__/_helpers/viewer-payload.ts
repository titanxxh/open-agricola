import { createSyncPayloadBatch } from '../../../shared/session/sync-payload'
import type { GameSession } from '../../game/authoritative-session'
import { normalizeRandomIds } from './random-ids'

export const seenBy = (session: GameSession, seat: number): unknown => normalizeRandomIds(JSON.parse(JSON.stringify(
  createSyncPayloadBatch(session)(session.getState(), [session.state.players[seat]!.id]),
  (key, value) => key === 'projectionHash' ? undefined : value,
)))
