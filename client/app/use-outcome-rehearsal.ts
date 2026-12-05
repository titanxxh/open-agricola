import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { GameSyncPayload } from '../../shared/contract/protocol/game'
import type { OutcomeRehearsalCommand, OutcomeRehearsalUpdate } from '../../shared/contract/protocol/outcome-rehearsal'
import type { GameTransport } from '../services/gameTransport'

type CandidateLog = {
  id: string
  candidate: string
  position: number
  total: number
  entries: GameSyncPayload['state']['log']
}

type PrivateUpdate = {
  transport: GameTransport
  playerIndex: number
  requiredActionNameKey?: string
  update: OutcomeRehearsalUpdate
  logs?: CandidateLog[]
}

// The private reply has its own lifetime. Only a real snapshot may enter useGameSync.
export const useOutcomeRehearsal = (transport: GameTransport, audienceIndex: number | null) => {
  const [current, setCurrent] = useState<PrivateUpdate | null>(null)
  const [pending, setPending] = useState(false)
  const inFlight = useRef<PrivateUpdate | null>(null)
  const latest = useRef<PrivateUpdate | null>(null)
  const replace = useCallback((next: PrivateUpdate | null) => {
    inFlight.current = null
    setPending(false)
    latest.current = next
    setCurrent(next)
  }, [])

  useLayoutEffect(() => {
    const unsubscribe = transport.onOutcomeRehearsalOffer?.(offer => {
      replace(offer ? { transport, playerIndex: offer.playerIndex, requiredActionNameKey: offer.requiredActionNameKey,
        update: { status: 'offered', offerId: offer.offerId } } : null)
    })
    return () => {
      unsubscribe?.()
      latest.current = null
      inFlight.current = null
    }
  }, [replace, transport])

  const visible = current?.transport === transport && current.playerIndex === audienceIndex ? current : null
  const update = visible?.update
  const branch = update?.status === 'active' || update?.status === 'passed' ? update : null
  const offerId = update && 'offerId' in update ? update.offerId : undefined
  const send = useCallback(async (command?: OutcomeRehearsalCommand['command']): Promise<{
    ok: boolean; error?: string; interaction?: GameSyncPayload['interaction']
  }> => {
    if (!visible || visible !== latest.current || inFlight.current) return { ok: false }
    inFlight.current = visible
    setPending(true)
    try {
      const reply = branch && command
        ? await transport.applyOutcomeRehearsalCommand?.(visible.playerIndex, branch.id, command)
        : offerId && !command ? await transport.startOutcomeRehearsal?.(visible.playerIndex, offerId) : undefined
      // A reconnect or a real update may already have invalidated the request.
      if (inFlight.current !== visible) return { ok: reply?.status === 'completed' }
      if (!reply || reply.status === 'rejected' || reply.status === 'completed') {
        replace(null)
        return { ok: reply?.status === 'completed' }
      }
      if (reply.status === 'active' || reply.status === 'passed') {
        const { id, candidate, position, total, response } = reply
        const previous = visible.logs?.filter(log => log.position < position) ?? []
        replace({ ...visible, update: reply, logs: [{ id, candidate, position, total, entries: response.state.log }, ...previous] })
        return response
      }
      replace({ ...visible, update: reply, logs: undefined })
      return { ok: false }
    } catch {
      if (inFlight.current === visible) replace(null)
      return { ok: false }
    }
  }, [branch, offerId, replace, transport, visible])

  const commands = useMemo(() => branch ? {
    resolveChoice: (_seat: number, value: string, payload?: Record<string, unknown>) =>
      send({ type: 'choice', value, payload }),
    commitSelection: (_seat: number, payload: Parameters<GameTransport['commitSelection']>[1]) =>
      send({ type: 'commitSelection', payload }),
    takeAnytimeAction: (_seat: number, actionId: string) => send({ type: 'anytime', actionId }),
    confirmFeed: (_seat: number, selections: Parameters<GameTransport['confirmFeed']>[1]) =>
      send({ type: 'choice', value: 'confirm', payload: { selections } }),
    undoStep: () => send({ type: 'undoStep' }),
    undoAction: () => send({ type: 'undoAction' }),
  } : transport, [branch, send, transport])

  return { branch, logs: visible?.logs, offerId, inProgress: current?.transport === transport && (current.update.status === 'active' || current.update.status === 'passed'), failedCandidate: update?.status === 'failed' ? update.candidate : undefined,
    requiredActionNameKey: visible?.requiredActionNameKey,
    pending: !!visible && pending, commands, start: () => send(), nextCandidate: () => send({ type: 'nextCandidate' }), abandon: () => send({ type: 'abandon' }) }
}
