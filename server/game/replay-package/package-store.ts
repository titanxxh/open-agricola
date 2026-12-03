import type { PostgresDatabase } from '../../database/postgres.ts'
import type { GameContextLifecycle } from '../../../shared/contract/protocol/game-context.ts'
import type { ReplayUnavailableError } from '../../../shared/contract/protocol/replay.ts'
import type {
  ReplayPackageIndex,
  ReplayPackageManifestResponse,
} from '../../../shared/replay-package/format.ts'
import { parseCustomCards, readReplayParticipants, replayAccessError, replayError } from '../replay-store.ts'

type PackageRow = {
  lifecycle: GameContextLifecycle
  replay_status: 'available' | 'legacy_no_replay' | 'expired' | null
  status: 'recording' | 'completed' | null
  locked_version: number | null
  job_status: 'queued' | 'running' | 'ready' | 'failed' | null
  /** Set once the package is complete. */
  published_at: number | null
}

type ManifestRow = PackageRow & {
  schema_version: number
  viewer_build_id: string
  game_build_id: string
  missing_prefix: number
  custom_cards_json: string
  index_json: string
}

type SegmentRow = PackageRow & { payload_gzip: Buffer | null }

const PACKAGE_COLUMNS = `
  context.lifecycle, context.replay_status, replay.status, replay.package_version AS locked_version,
  job.status AS job_status, package.created_at AS published_at`

const PACKAGE_TABLES = `
  FROM game_contexts AS context
  LEFT JOIN game_replays AS replay ON replay.room_id = context.room_id
  LEFT JOIN replay_package_jobs AS job ON job.room_id = context.room_id
  LEFT JOIN replay_packages AS package ON package.room_id = context.room_id`

const packageAccessError = (row: PackageRow | undefined): ReplayUnavailableError | null => {
  if (row?.replay_status === 'expired') {
    return replayError('context_expired', 'Replay has expired', row.lifecycle)
  }
  const refused = replayAccessError(row)
  if (!row || refused) return refused
  if (row.locked_version === null || row.job_status === 'failed') {
    return replayError('replay_unavailable', 'Replay is unavailable', row.lifecycle)
  }
  if (row.job_status !== 'ready' || row.published_at === null) {
    return replayError('replay_preparing', 'Replay is being prepared', row.lifecycle)
  }
  return null
}

/** Reads published packages. Access and content come from one statement, and the archive is never read. */
export class ReplayPackageStore {
  private readonly db: Pick<PostgresDatabase, 'prepare'>

  constructor(db: Pick<PostgresDatabase, 'prepare'>) {
    this.db = db
  }

  async manifest(roomId: string): Promise<ReplayPackageManifestResponse> {
    const row = await this.db.prepare(`
      SELECT ${PACKAGE_COLUMNS}, replay.schema_version, replay.viewer_build_id, replay.game_build_id,
             replay.missing_prefix, replay.custom_cards_json, package.index_json
      ${PACKAGE_TABLES}
      WHERE context.room_id = ?
    `).get<ManifestRow>(roomId)
    const refused = packageAccessError(row)
    if (!row || refused) return refused!
    return {
      ...JSON.parse(row.index_json) as ReplayPackageIndex,
      ok: true,
      kind: 'replayPackageManifest',
      roomId,
      schemaVersion: row.schema_version,
      viewerBuildId: row.viewer_build_id,
      gameBuildId: row.game_build_id,
      missingPrefix: row.missing_prefix === 1,
      participants: await readReplayParticipants(this.db, roomId),
      customCards: parseCustomCards(row.custom_cards_json),
    }
  }

  /** The stored gzip bytes. */
  async segment(
    roomId: string,
    segmentNo: number,
    contentHash: string,
  ): Promise<Buffer | ReplayUnavailableError> {
    const row = await this.db.prepare(`
      SELECT ${PACKAGE_COLUMNS}, segment.payload_gzip
      ${PACKAGE_TABLES}
      LEFT JOIN replay_package_segments AS segment
        ON segment.room_id = context.room_id AND segment.segment_no = ? AND segment.content_hash = ?
        AND context.replay_status = 'available' AND job.status = 'ready'
      WHERE context.room_id = ?
    `).get<SegmentRow>(segmentNo, contentHash, roomId)
    const refused = packageAccessError(row)
    if (!row || refused) return refused!
    return row.payload_gzip
      ?? replayError('replay_segment_unavailable', 'Replay segment not found', row.lifecycle)
  }
}
