import assert from 'node:assert/strict'
import { describe, expect, it, vi } from 'vitest'
import type { WebSocket } from 'ws'
import { gainLeaf } from '../../../shared/cards/helpers/pay-gain-node'
import type { ActiveOutcomeRehearsal, OutcomeRehearsalUpdate } from '../../../shared/contract/protocol/outcome-rehearsal'
import type { ClientCommand, ServerEvent } from '../../../shared/contract/protocol/ws'
import { createPaperKnifeSelection, paperKnifeCandidates } from '../../__tests__/_helpers/outcome-rehearsal-fixture'
import { recordedRouterFixture } from '../../__tests__/_helpers/room-router'
import { loadTestCardImpls } from '../../__tests__/_helpers/session-fixtures'
import { removePlayerFromRoom } from '../../game/room'
import { addRoomSpectator } from '../../game/room-spectators'
import { createConnectionCtx } from '../connection-ctx'
import { dispatch, finishConnection } from '../room-router'

const { newDeps, dispatch: submit } = recordedRouterFixture()
function client(deps: ReturnType<typeof newDeps>, user: string) {
  const messages: ServerEvent[] = []
  const ws = { OPEN: 1, readyState: 1, close: vi.fn(), send: (data: string) => messages.push(JSON.parse(data)) } as unknown as WebSocket
  return { messages, ctx: createConnectionCtx(ws, deps, true, user) }
}

async function pendingSelection(allGiveClay = false) {
  const deps = newDeps()
  const actor = client(deps, 'actor')
  const opponent = client(deps, 'opponent')
  const spectator = client(deps, 'spectator')
  await submit(actor.ctx, { type: 'createRoom', maxPlayers: 2 })
  const room = actor.ctx.currentRoom!
  await submit(opponent.ctx, { type: 'joinRoom', roomId: room.id })
  room.session.dispose()
  room.session = createPaperKnifeSelection()
  if (allGiveClay) loadTestCardImpls(room.session, {
    E105_Pioneer: { effect: { id: 'E105_Pioneer', onBuy: () => gainLeaf('E105_Pioneer', { clay: 2 }) } },
  })
  addRoomSpectator(room, spectator.ctx.ws)
  spectator.ctx.currentRoom = room
  const viewers = [opponent, spectator]
  for (const viewer of [actor, ...viewers]) viewer.messages.length = 0
  await submit(actor.ctx, { type: 'commitSelection', requestId: 'selection', playerIndex: 0, payload: { cardIds: paperKnifeCandidates } })
  const offer = actor.messages.find(e => e.type === 'outcomeRehearsalUpdate')
  assert.ok(offer?.update.status === 'offered')
  expect(offer).toMatchObject({ roomId: room.id, version: room.version, playerIndex: 0, requestId: 'selection' })
  expect(actor.messages.find(e => e.type === 'stateUpdate')).toMatchObject({ payload: { error: 'protectedObservationRejected' } })
  for (const viewer of viewers) {
    expect(viewer.messages.map(e => e.type)).toEqual(['stateUpdate'])
    expect(viewer.messages[0]).toMatchObject({ payload: { ok: true, interaction: { request: { kind: 'private-prompt' } } } })
    viewer.messages.length = 0
  }
  const initialOfferId = offer.update.offerId
  const start = (offerId = initialOfferId): ClientCommand =>
    ({ type: 'startOutcomeRehearsal', requestId: 'start', playerIndex: 0, expectedVersion: room.version, offerId })
  const play = (active: ActiveOutcomeRehearsal): ClientCommand => {
    const { interaction } = active.response
    assert.ok(interaction.stateId === 'wait' && interaction.request.kind === 'choice')
    const choice = interaction.request.options.find(option => option.sourceCard === 'A003_PaperKnife' && option.value !== '__skip__')
    assert.ok(choice)
    return { type: 'outcomeRehearsal', playerIndex: 0, expectedVersion: room.version, rehearsalId: active.id,
      requestId: 'play', command: { type: 'choice', value: choice.value } }
  }
  const send = async (cmd: ClientCommand) => {
    actor.messages.length = 0
    // No commandContext: this private exchange must never allocate a receipt.
    await dispatch(actor.ctx, cmd)
    const message = actor.messages.at(-1)
    assert.ok(message?.type === 'outcomeRehearsalUpdate')
    expect(message).toMatchObject({ roomId: room.id, version: room.version, requestId: cmd.requestId, playerIndex: 0 })
    return message.update
  }
  const nextCandidate = (passed: OutcomeRehearsalUpdate) => {
    assert.ok(passed.status === 'passed')
    return send({ type: 'outcomeRehearsal', requestId: 'next', playerIndex: 0, expectedVersion: room.version,
      rehearsalId: passed.id, command: { type: 'nextCandidate' } })
  }
  return { deps, room, actor, opponent, spectator, viewers, start, play, send, nextCandidate }
}

describe('WebSocket Outcome Rehearsal', () => {
  it('keeps each candidate private and commits the real renovation once before publishing it', async () => {
    const { deps, room, actor, viewers, start, send, play, nextCandidate } = await pendingSelection(true)
    const commit = vi.spyOn(deps.committer, 'commit')
    const version = room.version
    const tick = room.session.state.rngTick ?? 0
    let result = await send(start())
    for (const candidate of paperKnifeCandidates) {
      assert.ok(result.status === 'active')
      expect(result.candidate).toBe(candidate)
      expect(actor.messages).toHaveLength(1)
      expect(commit).not.toHaveBeenCalled()
      expect(room.version).toBe(version)
      expect(room.session.state.rngTick ?? 0).toBe(tick)
      for (const viewer of viewers) expect(viewer.messages).toEqual([])
      result = await send(play(result))
      if (result.status === 'passed') result = await nextCandidate(result)
    }
    expect(result).toEqual({ status: 'completed' })
    expect(commit).toHaveBeenCalledTimes(1)
    expect(room.version).toBe(version + 1)
    expect(room.session.state.rngTick).toBe(tick + 1)
    expect(actor.messages.map(e => e.type)).toEqual(['stateUpdate', 'outcomeRehearsalUpdate'])
    for (const viewer of viewers) expect(viewer.messages.map(e => e.type)).toEqual(['stateUpdate'])
    for (const viewer of [actor, ...viewers]) {
      expect(viewer.messages[0]).toMatchObject({ version: room.version, payload: { state: { players: [expect.objectContaining({ houseType: 'clay' }), expect.anything()] } } })
    }
    const step = await deps.commands.db.prepare('SELECT command_type, intent_json FROM game_replay_steps WHERE room_id=? ORDER BY step_no DESC LIMIT 1').get(room.id)
    expect(step).toEqual({ command_type: 'commitSelection', intent_json: '{"selectionKeys":["cardIds"]}' })
  })

  it.each([false, true])('holds the real draw behind persistence and settles a private request after retry (conflict=%s)', async (conflict) => {
    const { deps, room, actor, viewers, send, start, play, nextCandidate } = await pendingSelection(true)
    let candidate = await send(start())
    for (let i = 0; i < 2; i++) {
      assert.ok(candidate.status === 'active')
      candidate = await nextCandidate(await send(play(candidate)))
    }
    assert.ok(candidate.status === 'active' && candidate.position === 3)
    const passed = await send(play(candidate))
    assert.ok(passed.status === 'passed')
    actor.messages.length = 0
    const version = room.version
    const durable = vi.spyOn(deps.persistence, 'commitReplay').mockRejectedValueOnce(new Error('temporary write failure'))
    if (conflict) durable.mockResolvedValueOnce({ kind: 'conflict', error: 'Replay conflict' })
    const completion = dispatch(actor.ctx, { type: 'outcomeRehearsal', requestId: 'finish', playerIndex: 0,
      expectedVersion: version, rehearsalId: passed.id, command: { type: 'nextCandidate' } })
    await vi.waitFor(() => expect(actor.messages.map(event => event.type)).toEqual(['roomPersistencePaused']))
    expect((await deps.persistence.loadReplayHead(room.id))?.latestStepNo).toBe(version)
    for (const viewer of viewers) expect(viewer.messages.map(event => event.type)).toEqual(['roomPersistencePaused'])

    await completion
    expect(durable).toHaveBeenCalledTimes(2)
    if (conflict) {
      expect(room.version).toBe(version)
      expect(actor.messages).toEqual([
        expect.objectContaining({ type: 'roomPersistencePaused' }),
        expect.objectContaining({ type: 'error', requestId: 'finish', error: 'Replay conflict' }),
      ])
      for (const viewer of viewers) {
        expect(viewer.messages.map(event => event.type)).toEqual(['roomPersistencePaused'])
        await dispatch(viewer.ctx, { type: 'getState', requestId: 'read-frozen-room' })
        expect(viewer.messages.at(-1)).toMatchObject({ type: 'error', requestId: 'read-frozen-room' })
      }
    } else {
      expect(room.version).toBe(version + 1)
      expect(actor.messages.map(event => event.type)).toEqual(['roomPersistencePaused', 'stateUpdate', 'outcomeRehearsalUpdate', 'roomPersistenceResumed'])
      expect(actor.messages[2]).toMatchObject({ requestId: 'finish', update: { status: 'completed' } })
      for (const viewer of viewers) expect(viewer.messages.map(event => event.type)).toEqual(['roomPersistencePaused', 'stateUpdate', 'roomPersistenceResumed'])
    }
    expect((await deps.persistence.loadReplayHead(room.id))?.latestStepNo).toBe(room.version)
  })

  it('publishes the real pending and rejects the stale branch after the opponent changes their preferences', async () => {
    const { room, actor, opponent, send, start, play } = await pendingSelection()
    const candidate = await send(start())
    assert.ok(candidate.status === 'active')
    const stale = play(candidate)
    assert.ok(stale.type === 'outcomeRehearsal')
    const version = room.version
    actor.messages.length = 0
    await submit(opponent.ctx, { type: 'setPlayerPreferences', playerIndex: 1, preferences: { autoResolveIndependentReactions: false } })
    expect(room.version).toBe(version + 1)
    expect(actor.messages).toEqual([expect.objectContaining({ type: 'stateUpdate', payload: expect.objectContaining({
      interaction: expect.objectContaining({ request: expect.objectContaining({ kind: 'selection' }) }),
    }) })])
    expect(await send(stale)).toEqual({ status: 'rejected' })
    expect(await send({ ...stale, expectedVersion: room.version })).toEqual({ status: 'rejected' })
    expect(room.session.state.players[0]?.houseType).toBe('wood')
  })

  it('discards the active branch on owner disconnect before a new connection retakes the seat', async () => {
    const { room, deps, actor, send, start, play } = await pendingSelection()
    const first = await send(start())
    assert.ok(first.status === 'active')
    const stale = play(first)
    assert.ok(stale.type === 'outcomeRehearsal')
    await finishConnection(actor.ctx, () => { removePlayerFromRoom(room, actor.ctx.ws) })
    expect(room.session.applyOutcomeRehearsalCommand(0, stale)).toEqual({ status: 'rejected' })
    const resumed = client(deps, 'actor')
    await submit(resumed.ctx, { type: 'joinRoom', roomId: room.id })
    expect(resumed.messages.find(event => event.type === 'stateUpdate')).toMatchObject({ payload: { interaction: { request: { kind: 'selection' } } } })
    await dispatch(resumed.ctx, stale)
    expect(resumed.messages.at(-1)).toMatchObject({ type: 'outcomeRehearsalUpdate', update: { status: 'rejected' } })
  })

  it('names the failed candidate only to its owner and renews the offer after failure or abandonment', async () => {
    const { room, viewers, start, play, send, nextCandidate } = await pendingSelection()
    const version = room.version
    let next = await send(start())
    for (const candidate of paperKnifeCandidates) {
      assert.ok(next.status === 'active')
      expect(next.candidate).toBe(candidate)
      next = await send(play(next))
      if (next.status === 'passed') next = await nextCandidate(next)
    }
    assert.ok(next.status === 'active')
    const { interaction } = next.response
    assert.ok(interaction.stateId === 'wait' && interaction.request.kind === 'choice')
    const clay = interaction.request.options.find(option =>
      option.effectPreview?.kind === 'resourceExchange' && option.effectPreview.resourcesGained?.clay === 1)
    assert.ok(clay)
    next = await send({ type: 'outcomeRehearsal', requestId: 'resource', playerIndex: 0, rehearsalId: next.id, expectedVersion: version,
      command: { type: 'choice', value: clay.value } })
    assert.ok(next.status === 'failed' && next.offerId)
    expect(next).toEqual({ status: 'failed', candidate: 'E105_Pioneer', offerId: expect.any(String) })
    const retry = await send(start(next.offerId))
    assert.ok(retry.status === 'active')
    const stop = await send({ type: 'outcomeRehearsal', requestId: 'stop', expectedVersion: version,
      playerIndex: 0, rehearsalId: retry.id, command: { type: 'abandon' } })
    assert.ok(stop.status === 'abandoned' && stop.offerId)
    expect(stop.offerId).not.toBe(next.offerId)
    expect(await send(start(next.offerId))).toEqual({ status: 'rejected' })
    expect(await send(start(stop.offerId))).toMatchObject({ status: 'active', position: 1 })
    for (const viewer of viewers) expect(viewer.messages).toEqual([])
    expect(room.version).toBe(version)
    expect(room.session.getInteraction()).toMatchObject({ request: { kind: 'selection' } })
  })

  it('binds the fork to the submitting seat and socket and discards it on disconnect', async () => {
    const { deps, room, actor, opponent, spectator, start, send, play, nextCandidate } = await pendingSelection()
    const version = room.version
    const first = await send(start())
    assert.ok(first.status === 'active')
    const cmd = play(first)
    assert.ok(cmd.type === 'outcomeRehearsal')
    expect(await send({ ...cmd, rehearsalId: 'forged' })).toEqual({ status: 'rejected' })
    expect(await send({ ...cmd, expectedVersion: version - 1 })).toEqual({ status: 'rejected' })
    await dispatch(opponent.ctx, cmd)
    expect(opponent.messages.at(-1)).toMatchObject({ type: 'error' })
    await dispatch(spectator.ctx, cmd)
    expect(spectator.messages.at(-1)).toMatchObject({ type: 'error' })
    await finishConnection(opponent.ctx, () => { removePlayerFromRoom(room, opponent.ctx.ws) })
    const second = await nextCandidate(await send(cmd))
    assert.ok(second.status === 'active' && second.position === 2)
    const stale = play(second)
    const replacement = client(deps, 'actor')
    await submit(replacement.ctx, { type: 'joinRoom', roomId: room.id })
    await dispatch(replacement.ctx, stale)
    expect(replacement.messages.at(-1)).toMatchObject({ type: 'outcomeRehearsalUpdate', update: { status: 'rejected' } })
    await finishConnection(actor.ctx, () => { removePlayerFromRoom(room, actor.ctx.ws) })
    expect(room.version).toBe(version)
    expect(room.session.getInteraction()).toMatchObject({ request: { kind: 'selection' } })
    expect(room.session.getOutcomeRehearsalOffer(0)).toBeUndefined()
  })
})
