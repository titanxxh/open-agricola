import type {
  ReplayLayout,
  ReplayPerspective,
} from './types'
import type {
  ReplayJsonValue,
  ReplayGameState,
} from '../../shared/contract/protocol/replay'
import type { ReplayPackageManifest, ReplayPackageStep } from '../../shared/replay-package/format'
import { filterSerializedStateForPlayer } from '../../shared/projections/serialized-state'

export const validPerspective = (
  value: string | null,
  manifest: ReplayPackageManifest,
): ReplayPerspective | null => {
  if (value === 'open') return value
  const match = /^p([1-9]\d*)$/.exec(value ?? '')
  if (!match) return null
  const playerIndex = Number(match[1]) - 1
  return manifest.participants.some((participant) => participant.playerIndex === playerIndex)
    ? `p${playerIndex + 1}`
    : null
}

export const resolveLayout = (
  value: string | null,
  width: number,
): ReplayLayout =>
  value === 'timeline' || value === 'board'
    ? value
    : width <= 900
      ? 'board'
      : 'timeline'

export const frameForPerspective = (
  frame: ReplayGameState,
  perspective: ReplayPerspective,
): ReplayGameState => {
  if (perspective === 'open') return frame
  const playerIndex = Number(perspective.slice(1)) - 1
  const playerId = frame.players[playerIndex]?.id ?? null
  return filterSerializedStateForPlayer(frame, [playerId]) as ReplayGameState
}

export const intentForPerspective = (
  step: ReplayPackageStep,
  perspective: ReplayPerspective,
): ReplayJsonValue | undefined =>
  perspective === 'open'
  || step.playerIndex === null
  || step.playerIndex === Number(perspective.slice(1)) - 1
    ? step.intent
    : undefined

export const replayAssetUrl = (
  artUrl: string | null | undefined,
  apiBase: string,
): string | null | undefined =>
  artUrl?.startsWith('/replay-assets/')
    ? `${apiBase.replace(/\/$/, '')}${artUrl}`
    : artUrl
