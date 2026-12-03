import type { CustomCardDef } from '../contract/protocol/game.ts'
import type { ReplayJsonValue, ReplayParticipant, ReplayUnavailableError } from '../contract/protocol/replay.ts'
import type { JsonPatchOperation, JsonValue } from './json-patch.ts'

export const REPLAY_PACKAGE_VERSION = 1

/** The only place that defines how long a Public Package Segment may get. */
export const REPLAY_PACKAGE_LIMITS = {
  stepsPerSegment: 64,
  /** Uncompressed bytes at which a segment ends early. */
  segmentBytes: 4 * 1024 * 1024,
  /** Uncompressed bytes above which one Frame cannot be published. */
  singleFrameBytes: 20 * 1024 * 1024,
} as const

export type ReplayPackageLimits = { [Key in keyof typeof REPLAY_PACKAGE_LIMITS]: number }

/** The uncompressed JSON of one segment. Step `firstStepNo + n` is `frame` after the first n patches. */
export type ReplayPackageSegmentContent = {
  packageVersion: number
  firstStepNo: number
  frame: JsonValue
  patches: JsonPatchOperation[][]
}

export type ReplayPackageSegmentDescriptor = {
  segmentNo: number
  firstStepNo: number
  lastStepNo: number
  /** SHA-256 of the stored gzip bytes, used in the segment URL. */
  contentHash: string
  gzipBytes: number
  uncompressedBytes: number
}

export type ReplayPackageStep = {
  stepNo: number
  roomVersion: number
  playerIndex: number | null
  commandType: string
  intent: ReplayJsonValue
  /** The archive's hash of the original Frame, not of the name-free one. */
  frameHash: string
  createdAt: number
}

export type ReplayPackageUnavailableRange = {
  firstStepNo: number
  lastStepNo: number
  /** `damaged`: the archive failed its integrity check; `too_large`: one Frame exceeds the limit. */
  reason: 'damaged' | 'too_large'
}

/**
 * The stored part of the manifest. Names, custom cards and build ids come from
 * their own records when the manifest is served. Every step from `firstStepNo`
 * to `lastStepNo` is in exactly one segment or one unavailable range.
 */
export type ReplayPackageIndex = {
  packageVersion: number
  firstStepNo: number
  lastStepNo: number
  segments: ReplayPackageSegmentDescriptor[]
  /** Damaged archive rows may be missing here. */
  steps: ReplayPackageStep[]
  unavailable: ReplayPackageUnavailableRange[]
}

/** What the manifest endpoint serves. */
export type ReplayPackageManifest = ReplayPackageIndex & {
  ok: true
  kind: 'replayPackageManifest'
  roomId: string
  schemaVersion: number
  viewerBuildId: string
  gameBuildId: string
  missingPrefix: boolean
  /** Current names for the seat placeholders inside segments. */
  participants: ReplayParticipant[]
  customCards: CustomCardDef[]
}

export type ReplayPackageManifestResponse = ReplayPackageManifest | ReplayUnavailableError
