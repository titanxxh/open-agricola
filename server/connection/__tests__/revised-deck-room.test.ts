import { describe, expect, it, vi } from 'vitest'
import type { WebSocket } from 'ws'
import type { ClientCommand, ServerEvent } from '../../../shared/contract/protocol/ws'
import { withPinnedFghPool } from '../../__tests__/_helpers/fgh-pool'

vi.resetModules()
vi.doMock('../../../shared/contract/fgh-decks', async importOriginal => {
  const actual = await importOriginal<typeof import('../../../shared/contract/fgh-decks')>()
  return { ...actual, FGH_DECKS_ENABLED: true, exposedRevisedDeckIds: () => [...actual.baseRevisedDeckIds, ...actual.fghDeckIds] }
})
vi.doMock('../../../shared/cards/catalog', async importOriginal =>
  withPinnedFghPool(await importOriginal<typeof import('../../../shared/cards/catalog')>()))
vi.doMock('../../../shared/utils/rng', async importOriginal => ({
  ...await importOriginal<typeof import('../../../shared/utils/rng')>(),
  resolveSeed: () => 1872,
}))
const { recordedRouterFixture } = await import('../../__tests__/_helpers/room-router')
const { createConnectionCtx } = await import('../connection-ctx')
const { snapshotToRoom } = await import('../../game/room')
const { implementedMinorImprovementCards, implementedOccupationCards } = await import('../../../shared/cards/catalog')

const { newDeps, dispatch } = recordedRouterFixture()

const createActor = (userId = 'host', deps = newDeps()) => {
  const socket = { OPEN: 1, readyState: 1, send: vi.fn(), close: vi.fn() }
  const ctx = createConnectionCtx(socket as unknown as WebSocket, deps, true, userId)
  return { ctx, socket, deps }
}
type Actor = ReturnType<typeof createActor>
type CompletedReceipt = Extract<ServerEvent, { type: 'commandReceipt'; status: 'completed' }>
const lastOutcome = ({ socket }: Actor) => socket.send.mock.calls
  .map(([raw]: [string]) => JSON.parse(raw) as ServerEvent)
  .findLast((message): message is CompletedReceipt => message.type === 'commandReceipt' && message.status === 'completed')?.receipt.outcome

const deckById = new Map([...implementedOccupationCards, ...implementedMinorImprovementCards].map(card => [card.id, card.deck]))
const handDecks = (actor: Actor) => new Set(actor.ctx.currentRoom!.session.state.players
  .flatMap(player => [...player.occupationHand, ...player.minorHand]).map(id => deckById.get(id)))

type CreateRoom = Extract<ClientCommand, { type: 'createRoom' }>
const room = (extra: Partial<CreateRoom> = {}): CreateRoom => ({ type: 'createRoom', maxPlayers: 2, name: 'Host', ...extra })

const markRoomStarted = async ({ ctx }: Actor) => {
  ctx.currentRoom!.status = 'playing'
  ctx.currentRoom!.startedAt ??= 1
  expect((await ctx.committer!.prepareRoom(ctx.currentRoom!, { missingPrefix: false })).kind).toBe('committed')
}

const restartAndPlay = async (host: Actor) => {
  const roomId = host.ctx.currentRoom!.id
  await markRoomStarted(host)
  const hands = host.ctx.currentRoom!.session.state.players.map(player => player.occupationHand)
  const snapshot = (await host.deps.persistence.load(roomId))!
  const restored = snapshotToRoom(snapshot)
  const restarted = newDeps(host.deps.persistence)
  restarted.registry.set(restored)
  expect((await restarted.committer.prepareRoom(restored, { missingPrefix: true }, snapshot)).kind).toBe('committed')
  const resumed = createActor('host', restarted)
  await dispatch(resumed.ctx, { type: 'joinRoom', roomId, intent: 'resume', name: 'Host' })
  expect(resumed.ctx.currentRoom).toBe(restored)
  expect(restored.session.state.players.map(player => player.occupationHand)).toEqual(hands)
  expect(hands.flat()).not.toContain('E096_Elder')
  const actingIndex = restored.session.state.currentPlayerIndex
  const wood = restored.session.state.players[actingIndex]!.resources.wood
  await dispatch(resumed.ctx, { type: 'action', spaceId: 'forest' })
  expect(lastOutcome(resumed)).toMatchObject({ ok: true })
  expect(restored.session.state.players[actingIndex]!.resources.wood).toBeGreaterThan(wood)
  return restored
}

describe('revised deck choice at room creation', () => {
  it('deals only the chosen decks and records them in the game state', async () => {
    const actor = createActor()
    await dispatch(actor.ctx, room({ deckIds: ['g', ' F', 'Q'] }))
    expect(lastOutcome(actor)).toMatchObject({ ok: true })
    expect(actor.ctx.currentRoom!.session.state.deckIds).toEqual(['F', 'G'])
    expect(handDecks(actor)).toEqual(new Set(['F', 'G']))
  })

  it('records nothing when every deck is chosen or the field is absent', async () => {
    for (const extra of [{}, { deckIds: ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'] }, { deckIds: [] }]) {
      const actor = createActor()
      await dispatch(actor.ctx, room(extra))
      expect(lastOutcome(actor)).toMatchObject({ ok: true })
      expect(actor.ctx.currentRoom!.session.state).not.toHaveProperty('deckIds')
    }
  })

  it('rejects decks that cannot fill every hand or draft packet', async () => {
    const short = createActor()
    await dispatch(short.ctx, room({ deckIds: ['F'], hotseat: true }))
    expect(short.ctx.currentRoom).toBeNull()
    expect(lastOutcome(short)).toMatchObject({
      ok: false, code: 'revised_pool_insufficient',
      shortfall: { code: 'revised_pool_insufficient', playerCount: 2, deckIds: ['F'], needed: { occupation: 14, minor: 14 } },
    })

    const draft = createActor()
    await dispatch(draft.ctx, room({ maxPlayers: 3, deckIds: ['F', 'G'], draftMode: 'simultaneous', draftPoolSize: 10 }))
    expect(draft.ctx.currentRoom).toBeNull()
    expect(lastOutcome(draft)).toMatchObject({ ok: false, code: 'revised_pool_insufficient', shortfall: { needed: { occupation: 30 } } })
  })

  it('rejects a short solo pool and keeps the chosen decks in the solo setup', async () => {
    const short = createActor()
    await dispatch(short.ctx, room({ maxPlayers: 1, soloHandMode: 'choose-7', deckIds: ['F'] }))
    expect(short.ctx.currentRoom).toBeNull()
    expect(lastOutcome(short)).toMatchObject({ ok: false, code: 'revised_pool_insufficient', shortfall: { needed: { occupation: 10 } } })

    const solo = createActor()
    await dispatch(solo.ctx, room({ maxPlayers: 1, deckIds: ['G', 'F'] }))
    expect(lastOutcome(solo)).toMatchObject({ ok: true })
    expect(solo.ctx.currentRoom!.session.state.deckIds).toEqual(['F', 'G'])
    expect(solo.ctx.currentRoom!.creationConfiguration?.configuration.deckIds).toEqual(['F', 'G'])
  })
})

describe('revised deck choice after creation', () => {
  it('starts the rematch with the same decks', async () => {
    const actor = createActor()
    await dispatch(actor.ctx, room({ hotseat: true, deckIds: ['F', 'G'] }))
    const previousRoomId = actor.ctx.currentRoom!.id
    await markRoomStarted(actor)

    await dispatch(actor.ctx, { type: 'newGame' })

    expect(actor.ctx.currentRoom!.id).not.toBe(previousRoomId)
    expect(actor.ctx.currentRoom!.session.state.deckIds).toEqual(['F', 'G'])
    expect(handDecks(actor)).toEqual(new Set(['F', 'G']))
  })

  it('restores a room with chosen decks after a restart and plays on', async () => {
    const host = createActor('host')
    await dispatch(host.ctx, room({ hotseat: true, deckIds: ['F', 'G'] }))
    const restored = await restartAndPlay(host)
    expect(restored.session.state.deckIds).toEqual(['F', 'G'])
  })

  it('restores a room without a deck choice after a restart and plays on', async () => {
    const host = createActor('host')
    await dispatch(host.ctx, room({ hotseat: true }))
    const restored = await restartAndPlay(host)
    expect(restored.session.state).not.toHaveProperty('deckIds')
  })
})
