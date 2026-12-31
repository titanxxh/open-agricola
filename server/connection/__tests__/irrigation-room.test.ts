import { describe, expect, it, vi } from 'vitest'
import type { WebSocket } from 'ws'
import type { ClientCommand, ServerEvent } from '../../../shared/contract/protocol/ws'
import { recordedRouterFixture } from '../../__tests__/_helpers/room-router'
import { createConnectionCtx } from '../connection-ctx'
import { snapshotToRoom } from '../../game/room'

const { newDeps, dispatch } = recordedRouterFixture()

const createActor = (irrigationEnabled?: boolean) => {
  const deps = newDeps()
  const socket = { OPEN: 1, readyState: 1, send: vi.fn(), close: vi.fn() }
  const ctx = createConnectionCtx(socket as unknown as WebSocket, { ...deps, irrigationEnabled }, true, 'host')
  return { ctx, socket, deps }
}

type Actor = ReturnType<typeof createActor>
type CompletedReceipt = Extract<ServerEvent, { type: 'commandReceipt'; status: 'completed' }>
const lastOutcome = ({ socket }: Actor) => socket.send.mock.calls
  .map(([raw]: [string]) => JSON.parse(raw) as ServerEvent)
  .findLast((message): message is CompletedReceipt => message.type === 'commandReceipt' && message.status === 'completed')?.receipt.outcome

type CreateRoom = Extract<ClientCommand, { type: 'createRoom' }>
const irrigationRoom = (extra: Partial<CreateRoom> = {}): CreateRoom =>
  ({ type: 'createRoom', maxPlayers: 2, name: 'Host', hotseat: true, enableIrrigation: true, ...extra })

describe('Irrigation rooms', () => {
  it('rejects a new Irrigation room while the switch is off and still creates a base game', async () => {
    const actor = createActor(false)
    await dispatch(actor.ctx, irrigationRoom())
    expect(actor.ctx.currentRoom).toBeNull()
    expect(lastOutcome(actor)).toMatchObject({ ok: false, error: 'Irrigation games are not available' })

    await dispatch(actor.ctx, irrigationRoom({ enableIrrigation: undefined }))
    expect(lastOutcome(actor)).toMatchObject({ ok: true })
    expect(actor.ctx.currentRoom!.session.state).not.toHaveProperty('enableIrrigation')
    expect(actor.ctx.currentRoom!.session.state.players.every(player => player.canals === undefined)).toBe(true)
  })

  it.each([
    ['alone', {}],
    ['with Farmers of the Moor', { enableFarmersOfTheMoor: true, allowIncompleteFarmersOfTheMoorMinorDeal: true }],
  ] as const)('creates, restores and rematches an Irrigation room %s', async (_name, extra) => {
    const actor = createActor(true)
    await dispatch(actor.ctx, irrigationRoom(extra))
    const room = actor.ctx.currentRoom!
    const roomId = room.id
    const variants = { enableIrrigation: true, enableFarmersOfTheMoor: 'enableFarmersOfTheMoor' in extra }
    expect(room).toMatchObject(variants)
    expect(room.session.state).toMatchObject(variants)

    const saved = (await actor.deps.persistence.load(roomId))!
    expect(saved.meta).toMatchObject(variants)
    const restored = snapshotToRoom(saved)
    expect(restored).toMatchObject(variants)
    expect(restored.session.state.players.map(player => player.canals)).toEqual([[], []])
    restored.session.dispose()

    room.status = 'playing'
    room.startedAt ??= 1
    expect((await actor.ctx.committer!.prepareRoom(room, { missingPrefix: false })).kind).toBe('committed')
    await dispatch(actor.ctx, { type: 'newGame' })
    expect(actor.ctx.currentRoom!.id).not.toBe(roomId)
    expect(actor.ctx.currentRoom).toMatchObject(variants)
    expect(actor.ctx.currentRoom!.session.state).toMatchObject(variants)
  })

  it('rejects Irrigation together with the Classic Edition', async () => {
    const actor = createActor(true)
    actor.ctx.classicEditionEnabled = true
    await dispatch(actor.ctx, irrigationRoom({ cardEdition: 'classic', classicDeckIds: ['CE'] }))
    expect(actor.ctx.currentRoom).toBeNull()
    expect(lastOutcome(actor)).toMatchObject({ ok: false, code: 'classic_edition_incompatible' })
  })
})
