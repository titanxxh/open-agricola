import { describe, expect, it, vi } from 'vitest'
import type { ClientCommand } from '../../shared/contract/protocol/ws'
import type { ConnectionCtx } from '../connection/connection-ctx'
import { createConnectionCtx } from '../connection/connection-ctx'
import { snapshotToRoom, type Room } from '../game/room'
import { setWorkersAtHome } from '../../shared/domain/player'
import { pushToCardStack } from '../../shared/cards/helpers/card-state'
import { recordedRouterFixture } from './_helpers/room-router'
import { createWorkSession } from './_helpers/session-fixtures'

const { newDeps, dispatch } = recordedRouterFixture()
type Deps = ReturnType<typeof newDeps>

const client = (deps: Deps, userId: string) => {
  const ws = { OPEN: 1, readyState: 1, send: vi.fn(), close: vi.fn() }
  return createConnectionCtx(ws as never, deps as never, true, userId)
}
const sent = (ctx: ConnectionCtx) => vi.mocked(ctx.ws.send).mock.calls.map(([message]) => JSON.parse(String(message)))
const clear = (...ctxs: ConnectionCtx[]) => ctxs.forEach(ctx => vi.mocked(ctx.ws.send).mockClear())
const settle = () => new Promise(resolve => setTimeout(resolve, 30))

const guestRoomGame = () => createWorkSession({ seed: 2203, configure: state => {
  state.round = 5
  state.currentPlayerIndex = 1
  for (const space of state.actionSpaces) space.takenBy = []
  for (const player of state.players) {
    for (const resource of Object.keys(player.resources)) Reflect.set(player.resources, resource, 0)
    player.minorHand = ['__test_placeholder__']
    player.occupationHand = ['__test_placeholder__']
    player.minorPlayed = []
    player.occupationPlayed = []
    player.improvements = []
    player.cardStates = {}
    setWorkersAtHome(state, player, 2)
  }
  const p0 = state.players[0]!
  p0.resources.vegetable = 1
  p0.improvements = ['Major_Fireplace1']
  state.availableMajorImprovements = state.availableMajorImprovements.filter(id => id !== 'Major_Fireplace1')
  p0.fields = [{ row: 0, col: 0, stacks: [] }] as never
  p0.minorPlayed = ['E022_GuestRoom']
  pushToCardStack(p0, 'E022_GuestRoom', ['food'])
} })

const choiceOptions = (room: Room) => {
  const interaction = room.session.getInteraction()
  return interaction.stateId === 'wait' && interaction.request.kind === 'choice' ? interaction.request.options : []
}

describe('#2203 a failed answer at the router', () => {
  it('sends nothing to the other seat and leaves the room version and the stored game unchanged', async () => {
    const deps = newDeps()
    const host = client(deps, 'host')
    const second = client(deps, 'second')
    await dispatch(host, { type: 'createRoom', maxPlayers: 2 } as ClientCommand)
    const room = host.currentRoom!
    await dispatch(second, { type: 'joinRoom', roomId: room.id } as ClientCommand)
    expect(room.status).toBe('playing')
    const seat = (index: number) => host.currentPlayerIndex === index ? host : second
    const game = guestRoomGame()
    try { room.session.loadState(game.state) } finally { game.dispose() }
    expect((await deps.committer.commit(room, room.session.getState(), { commandType: 'loadGame', intentJson: '{}' }, 0)).kind)
      .toBe('committed')
    const send = async (index: number, command: ClientCommand) => {
      await dispatch(seat(index), command)
      await settle()
    }

    await send(1, { type: 'action', spaceId: 'forest' } as ClientCommand)
    await send(1, { type: 'choice', value: 'confirm' } as ClientCommand)
    const ordinary = choiceOptions(room).find(option => option.labelKey === 'actions.place-farmer.name')!
    await send(0, { type: 'choice', value: ordinary.value } as ClientCommand)
    await send(0, { type: 'anytime', actionId: 'exchange' } as ClientCommand)
    const recipe = choiceOptions(room).find(option => option.sourceCard === 'Major_Fireplace1' && option.value.startsWith('trade:'))!
    await send(0, { type: 'choice', value: recipe.value } as ClientCommand)
    expect(room.session.state.players[0]!.resources.vegetable).toBe(0)
    expect(choiceOptions(room).find(option => option.value === 'grain-utilization')).toMatchObject({
      disabled: true, disabledReasonKey: 'ui.interactionTriggerUnavailable',
    })

    const version = room.version
    const stored = (await deps.persistence.load(room.id))!
    const memory = JSON.stringify(room.session.getState().state)
    clear(host, second)
    await send(0, { type: 'choice', value: 'grain-utilization' } as ClientCommand)

    expect(sent(seat(1))).toEqual([])
    expect(sent(seat(0)).some(message => message.payload?.ok === false && message.payload?.error === 'choice disabled')).toBe(true)
    expect(room.version).toBe(version)
    expect(JSON.stringify(room.session.getState().state)).toBe(memory)
    const after = (await deps.persistence.load(room.id))!
    expect(after.version).toBe(stored.version)
    const restored = snapshotToRoom(after)
    try {
      expect(choiceOptions(restored).find(option => option.value === 'grain-utilization')?.disabled).toBe(true)
      expect(JSON.parse(JSON.stringify(restored.session.getState().state))).toEqual(JSON.parse(memory))
    } finally {
      restored.session.dispose()
    }

    clear(host, second)
    await send(0, { type: 'choice', value: 'day-laborer' } as ClientCommand)
    expect(room.version).toBeGreaterThan(version)
    expect(sent(seat(1)).some(message => message.type === 'stateUpdate')).toBe(true)
  }, 60_000)
})
