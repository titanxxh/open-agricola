import type { CustomCardDef } from '../contract/protocol/game.ts'
import type { ReplayJsonValue, ReplayParticipant, ReplayUnavailableError } from '../contract/protocol/replay.ts'
import type { JsonPatchOperation, JsonValue } from './json-patch.ts'

export const REPLAY_PACKAGE_VERSION = 1

export const REPLAY_PACKAGE_LIMITS = {
  stepsPerSegment: 64,
  segmentBytes: 4 * 1024 * 1024,
  singleFrameBytes: 20 * 1024 * 1024,
} as const

export type ReplayPackageLimits = { [Key in keyof typeof REPLAY_PACKAGE_LIMITS]: number }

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
  frameHash: string
  createdAt: number
}

export type ReplayPackageUnavailableRange = {
  firstStepNo: number
  lastStepNo: number
  reason: 'damaged' | 'too_large'
}

export type ReplayPackageIndex = {
  packageVersion: number
  firstStepNo: number
  lastStepNo: number
  segments: ReplayPackageSegmentDescriptor[]
  steps: ReplayPackageStep[]
  unavailable: ReplayPackageUnavailableRange[]
}

export type ReplayPackageManifest = ReplayPackageIndex & {
  ok: true
  kind: 'replayPackageManifest'
  roomId: string
  schemaVersion: number
  viewerBuildId: string
  gameBuildId: string
  missingPrefix: boolean
  participants: ReplayParticipant[]
  customCards: CustomCardDef[]
}

export type ReplayPackageManifestResponse = ReplayPackageManifest | ReplayUnavailableError
