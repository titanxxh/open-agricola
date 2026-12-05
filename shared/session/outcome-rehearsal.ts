import { sha256 } from '@noble/hashes/sha2.js'
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js'
import { canonicalJson } from '../contract/authoritative-command'
import type { ActiveOutcomeRehearsal, OutcomeRehearsalCommand, PassedOutcomeRehearsal, RehearsalStep } from '../contract/protocol/outcome-rehearsal'
import type { ClientInteractionState, GameSyncPayload } from '../contract/protocol/game'
import type { InteractionCommand, InteractionState } from '../contract/types'
import type { SessionResponse } from './session-core'

export type OutcomeRehearsalResult =
  | ActiveOutcomeRehearsal
  | PassedOutcomeRehearsal
  | { status: 'failed'; candidate: string }
  | { status: 'rejected' | 'abandoned' }
  | { status: 'completed'; response: SessionResponse }

export type RehearsalBoundary = { status: 'active' | 'passed' | 'failed'; response: SessionResponse }

export type RehearsalBranch = {
  initial: RehearsalBoundary
  restoreAfterDraw: (rngTick: number) => SessionResponse
  apply: (step: RehearsalStep) => RehearsalBoundary
  view: (response: SessionResponse) => GameSyncPayload
  dispose: () => void
}

export type RehearsalPath = {
  initial: string
  restoreAfterDraw: RehearsalBranch['restoreAfterDraw']
  steps: { command: RehearsalStep; after: string }[]
}

type RehearsalOffer = {
  playerIndex: number
  candidates: readonly string[]
  requiredActionNameKey?: string
  valid: () => boolean
  start: (candidate: string) => RehearsalBranch
  finish: (pathFor: (actualPick: string) => RehearsalPath | undefined) => SessionResponse
}

const isUndo = (command: InteractionCommand) => command === 'undoStep' || command === 'undoAction'
const isActorInteraction = (interaction: ClientInteractionState): interaction is InteractionState =>
  interaction.stateId !== 'wait' || interaction.request.kind !== 'private-prompt'

// Rule state and the decision offered must agree. The real draw advances its RNG
// and has already published the rejection. Each run also owns its undo history.
export function rehearsalBoundaryKey({ status, response: { state, interaction } }: RehearsalBoundary): string {
  const { log: _log, events: _events, nextEventSeq: _eventSeq, publicEventArchive: _archive,
    nextPublicEventArchivePacketSeq: _packetSeq, pendingUndoBoundary: _undo, rngTick: _rng, ...rules } = state
  const base = {
    stateId: interaction.stateId,
    allowedCommands: interaction.allowedCommands.filter(command => !isUndo(command)),
    anytimeActions: interaction.anytimeActions.map(action => action.id),
  }
  const decision = interaction.stateId === 'wait'
    ? { ...base, playerIndex: interaction.playerIndex, spaceId: interaction.spaceId, promptKey: interaction.promptKey,
        promptParams: interaction.promptParams, sourceCard: interaction.sourceCard, request: interaction.request }
    : base
  const players = state.players.map(({ name: _name, nameIsDefault: _defaultName, ...player }) => player)
  return bytesToHex(sha256(utf8ToBytes(canonicalJson({ status, rules: { ...rules, players }, decision }))))
}

type Attempt = {
  candidate: string
  id: string
  branch: RehearsalBranch
  boundary: RehearsalBoundary
  path: RehearsalPath
}

type Run = {
  offer: RehearsalOffer
  position: number
  paths: Map<string, RehearsalPath>
  attempt?: Attempt
}

/** Owned by one GameCore, outside its private cursor and public snapshots. */
export class OutcomeRehearsal {
  private offered?: RehearsalOffer & { id: string }
  private run?: Run

  offer(offer: RehearsalOffer): void {
    this.clear()
    if (!offer.candidates.length) return
    this.offered = { ...offer, id: crypto.randomUUID(), candidates: [...offer.candidates] }
  }

  clear(playerIndex?: number): void {
    if (playerIndex !== undefined && playerIndex !== this.offered?.playerIndex) return
    this.run?.attempt?.branch.dispose()
    this.run = undefined
    this.offered = undefined
  }

  invalidateIfChanged(): void {
    if (this.offered && !this.offered.valid()) this.clear()
  }

  getOffer(playerIndex: number): { id: string; requiredActionNameKey?: string } | undefined {
    const offer = this.offered
    if (!offer || offer.playerIndex !== playerIndex) return
    if (!offer.valid()) {
      this.clear()
      return
    }
    if (!this.run) return { id: offer.id, requiredActionNameKey: offer.requiredActionNameKey }
  }

  start(playerIndex: number, offerId: string): OutcomeRehearsalResult {
    const offer = this.offered
    if (!offer || offer.id !== offerId || !this.getOffer(playerIndex)) return { status: 'rejected' }
    this.run = { offer, position: 0, paths: new Map() }
    return this.advance(this.run)
  }

  apply(playerIndex: number, envelope: OutcomeRehearsalCommand): OutcomeRehearsalResult {
    const run = this.run
    const attempt = run?.attempt
    if (!run || !attempt || run.offer.playerIndex !== playerIndex ||
        envelope?.type !== 'outcomeRehearsal' || envelope.rehearsalId !== attempt.id || !envelope.command) {
      return { status: 'rejected' }
    }
    if (!run.offer.valid()) {
      this.clear()
      return { status: 'rejected' }
    }
    if (attempt.boundary.status === 'passed' && envelope.command.type !== 'nextCandidate' && envelope.command.type !== 'abandon') {
      return { status: 'rejected' }
    }
    switch (envelope.command.type) {
      case 'nextCandidate':
        if (attempt.boundary.status !== 'passed') return { status: 'rejected' }
        this.savePath(run, attempt)
        return this.advance(run)
      case 'abandon':
        this.returnToOffer()
        return { status: 'abandoned' }
      case 'undoStep':
      case 'undoAction':
        try {
          return this.undo(run, attempt, envelope.command.type)
        } catch {
          return this.fail(attempt.candidate)
        }
      case 'choice':
      case 'anytime':
      case 'commitSelection': {
        try {
          const command = structuredClone(envelope.command)
          const boundary = attempt.branch.apply(command)
          if (boundary.status === 'failed') return this.fail(attempt.candidate)
          if (boundary.response.ok) {
            attempt.path.steps.push({ command, after: rehearsalBoundaryKey(boundary) })
          }
          attempt.boundary = boundary.response.ok ? boundary : { ...boundary, status: 'active' }
        } catch {
          return this.fail(attempt.candidate)
        }
        return this.present(run, attempt)
      }
      default:
        return { status: 'rejected' }
    }
  }

  private advance(run: Run): OutcomeRehearsalResult {
    const candidate = run.offer.candidates[run.position++]!
    let attempt: Attempt
    try {
      const branch = run.offer.start(candidate)
      attempt = {
        candidate, branch, id: crypto.randomUUID(), boundary: branch.initial,
        path: { initial: rehearsalBoundaryKey(branch.initial), restoreAfterDraw: branch.restoreAfterDraw, steps: [] },
      }
      run.attempt = attempt
      if (!attempt.boundary.response.ok || attempt.boundary.status === 'failed') return this.fail(candidate)
    } catch {
      return this.fail(candidate)
    }
    return this.present(run, attempt)
  }

  private present(run: Run, attempt: Attempt): OutcomeRehearsalResult {
    if (attempt.boundary.status !== 'passed') return this.view(run, attempt)
    if (run.position === run.offer.candidates.length) {
      this.savePath(run, attempt)
      this.clear()
      return { status: 'completed', response: run.offer.finish(pick => run.paths.get(pick)) }
    }
    const view = attempt.branch.view(attempt.boundary.response)
    return {
      status: 'passed', id: attempt.id, position: run.position, total: run.offer.candidates.length, candidate: attempt.candidate,
      response: { ...view, historyLength: 0, hasActionStartSnapshot: false,
        interaction: { stateId: 'idle', allowedCommands: [], anytimeActions: [] } },
    }
  }

  private savePath(run: Run, attempt: Attempt): void {
    run.paths.set(attempt.candidate, attempt.path)
    attempt.branch.dispose()
    run.attempt = undefined
  }

  private returnToOffer(): void {
    this.run?.attempt?.branch.dispose()
    this.run = undefined
    if (this.offered) this.offered.id = crypto.randomUUID()
  }

  private fail(candidate: string): OutcomeRehearsalResult {
    this.returnToOffer()
    return { status: 'failed', candidate }
  }

  private view(run: Run, attempt: Attempt): OutcomeRehearsalResult {
    const view = attempt.branch.view(attempt.boundary.response)
    if (!isActorInteraction(view.interaction)) return this.fail(attempt.candidate)
    const allowedCommands: InteractionCommand[] = view.interaction.allowedCommands.filter(command => !isUndo(command))
    if (attempt.path.steps.length > 0) allowedCommands.push('undoStep', 'undoAction')
    return {
      status: 'active', id: attempt.id, position: run.position, total: run.offer.candidates.length, candidate: attempt.candidate,
      response: {
        ...view,
        historyLength: attempt.path.steps.length, hasActionStartSnapshot: attempt.path.steps.length > 0,
        interaction: { ...view.interaction, allowedCommands },
      },
    }
  }

  private undo(run: Run, attempt: Attempt, type: 'undoStep' | 'undoAction'): OutcomeRehearsalResult {
    if (attempt.path.steps.length === 0) return { status: 'rejected' }
    // Rebuild the retained prefix from the forced outcome. Native undo may cross
    // the draw or a pre-existing scope, and undone commands must never run live.
    const retained = type === 'undoAction' ? [] : attempt.path.steps.slice(0, -1)
    const fresh = run.offer.start(attempt.candidate)
    attempt.branch.dispose()
    attempt.branch = fresh
    attempt.boundary = attempt.branch.initial
    if (rehearsalBoundaryKey(attempt.boundary) !== attempt.path.initial) return this.fail(attempt.candidate)
    for (const step of retained) {
      attempt.boundary = attempt.branch.apply(step.command)
      if (!attempt.boundary.response.ok || rehearsalBoundaryKey(attempt.boundary) !== step.after) return this.fail(attempt.candidate)
    }
    attempt.path.steps = retained
    return this.view(run, attempt)
  }
}
