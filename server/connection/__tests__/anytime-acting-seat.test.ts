import { describe, expect, it, vi } from 'vitest'
import { recordedRouterFixture } from '../../__tests__/_helpers/room-router'
import { createWorkSession } from '../../__tests__/_helpers/session-fixtures'
import { createConnectionCtx } from '../connection-ctx'

import '../../../shared/cards/A/A132_Publican'

const { newDeps, dispatch } = recordedRouterFixture()

const client = (deps: ReturnType<typeof newDeps>, userId: string) => {
  const ws = { OPEN: 1, readyState: 1, send: vi.fn(), close: vi.fn() }
  return createConnectionCtx(ws as never, deps, true, userId)
}

const messages = (ctx: ReturnType<typeof client>) => vi.mocked(ctx.ws.send).mock.calls
  .map(([raw]) => JSON.parse(String(raw)))
  .filter((message) => message.type !== 'commandReceipt')

describe('anytime command seat', () => {
  it('lets only the Publican prompt recipient take an anytime action while the Sow scope is unguarded', async () => {
    const deps = newDeps()
    const host = client(deps, 'host')
    const second = client(deps, 'second')
    await dispatch(host, { type: 'createRoom', maxPlayers: 2 })
    const room = host.currentRoom!
    await dispatch(second, { type: 'joinRoom', roomId: room.id })
    expect([host.currentPlayerIndex, second.currentPlayerIndex]).toEqual([0, 1])
    const work = createWorkSession({ configure(state) {
      state.currentPlayerIndex = 1
      state.round = 1
      state.roundActionOrder = state.roundActionOrder.map(() => null)
      state.roundActionOrder[0] = 'grain-utilization'
      for (const player of state.players) {
        player.occupationHand = ['__test_placeholder__']
        player.minorHand = ['__test_placeholder__']
        const house = player.roomTiles[0]!
        player.resources.sheep = 1
        player.houseAnimals = { [`${house.row}-${house.col}`]: 'sheep' }
      }
      state.players[0]!.occupationPlayed.push('A132_Publican')
      state.players[0]!.resources.grain = 3
      state.players[0]!.improvements.push('Major_Fireplace2')
      state.players[1]!.resources.grain = 0
      state.players[1]!.fields = [{ row: 0, col: 0, stacks: [] }, { row: 0, col: 1, stacks: [] }]
      state.players[1]!.improvements.push('Major_Fireplace1')
      state.availableMajorImprovements = state.availableMajorImprovements
        .filter((id) => id !== 'Major_Fireplace1' && id !== 'Major_Fireplace2')
    } })
    try { room.session.loadState(work.state) } finally { work.dispose() }

    await dispatch(second, { type: 'action', spaceId: 'grain-utilization' })
    await dispatch(second, { type: 'choice', value: 'confirm' })
    expect(room.session.getInteraction()).toMatchObject({ stateId: 'wait', playerIndex: 0, sourceCard: 'A132_Publican' })
    const before = JSON.stringify(room.session.state)
    const version = room.version

    vi.mocked(second.ws.send).mockClear()
    await dispatch(second, { type: 'anytime', actionId: 'exchange', requestId: 'sower-anytime' })
    expect(messages(second)).toEqual([
      { type: 'error', error: 'seat mismatch: you cannot act on another player', requestId: 'sower-anytime' },
    ])
    expect(JSON.stringify(room.session.state)).toBe(before)
    expect(room.version).toBe(version)

    vi.mocked(host.ws.send).mockClear()
    await dispatch(host, { type: 'anytime', actionId: 'exchange', requestId: 'publican-anytime' })
    expect(room.version).toBe(version + 1)
    expect(messages(host).map((message) => message.payload?.error)).not.toContain('not your turn')
    const interaction = room.session.getInteraction()
    expect(interaction).toMatchObject({ stateId: 'wait', playerIndex: 0 })
    if (interaction.stateId !== 'wait') throw new Error('expected the cooking choice')
    expect(interaction.request.kind).not.toBe('confirm-player-switch')
  })
})
