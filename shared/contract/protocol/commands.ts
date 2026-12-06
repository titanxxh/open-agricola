import type { ClassicPoolShortfall } from '../card-edition'
import type { SoloCreationErrorCode, SoloCreationConfiguration, SoloCreationIssue } from '../game-creation'

export type CommandIdentity = { scopeId: string; commandId: string }
export type CommandScope = { scopeId: string; expiresAt: number }
export type CommandInput = { expectedVersion: number; inputWindowId?: string }
export type CommandOutcome = {
  ok: boolean
  roomId?: string
  roomVersion?: number
  stepNo?: number
  frameHash?: string
  playerIndex?: number
  error?: string
  code?: string
  shortfall?: ClassicPoolShortfall
  creationAdjustment?: { configuration: SoloCreationConfiguration; issues: SoloCreationIssue[] }
}
export type CommandErrorCode = 'command_identity_required' | 'command_scope_expired' | 'command_content_conflict' | 'command_input_stale' | 'command_pending' | 'client_refresh_required' | SoloCreationErrorCode
export type CommandReceipt = CommandIdentity & { outcome: CommandOutcome }
export type InputWindow = { id: string; kind: 'draft' | 'parent' | 'solo-hand' }
