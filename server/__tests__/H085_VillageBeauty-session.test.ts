import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { markAllWorkersUsed } from '../../shared/domain/player'


const id = 'H085_VillageBeauty'

it.each(['work', 'feed', 'full work', 'full feed', 'short'])('anytime room check in %s', mode => {
  const session = mixedSession(4, (state, p) => {
    p.occupationPlayed = [id, 'D122_ClayCarrier']
    if (!mode.startsWith('full')) {
      p.roomTiles.push({ row: 0, col: 0 })
      p.rooms++
    }
    if (mode === 'short') p.resources.food = 2
    if (mode.endsWith('feed')) Object.assign(p.resources, { food: 3, grain: 1 })
    if (mode.endsWith('feed')) for (const q of state.players) markAllWorkersUsed(state, q)
  })
  const before = mode.endsWith('feed') ? session.performRoundEnd() : session.takeAction(0, 'farmland')
  if (mode.endsWith('feed')) expect(session.peekEnginePendingEnvelope()?.syntheticKind).toBe('post-reap-anytime')
  const active = mode === 'work' || mode === 'feed'
  expect(before.interaction.anytimeActions.some(a => a.id === id + '-grow')).toBe(active)
  const r = session.takeAnytimeAction(0, id + '-grow')
  expect(r.ok, r.error).toBe(active)
  const p = r.state.players[0]!
  const babies = p.workers.filter(w => w.isNewborn)
  expect(babies).toHaveLength(Number(active))
  expect(p.resources.food).toBe(mode.endsWith('feed') ? (active ? 0 : 3) : mode === 'short' ? 2 : active ? 7 : 10)
  if (active) {
    expect(p.cardStates[id]?.extraData?.heldWorkerId).toBe(babies[0]!.id)
    expect(r.state.actionSpaces.some(s => s.takenBy.some(w => w.playerId === p.id && w.workerId === babies[0]!.id))).toBe(false)
  }
})

it.each([6, 11])('checks Visionary before charging for growth in round %i', round => {
  const session = mixedSession(round, (_, p) => {
    p.occupationPlayed = [id, 'E155_Visionary']
    p.roomTiles.push({ row: 0, col: 0 })
    p.rooms++
    p.resources.food = 3
  })
  const enabled = round === 11
  expect(session.getState().interaction.anytimeActions.some(a => a.id === id + '-grow')).toBe(enabled)
  const r = session.takeAnytimeAction(0, id + '-grow')
  expect(r.ok).toBe(enabled)
  const p = r.state.players[0]!
  expect(p.resources.food).toBe(enabled ? 0 : 3)
  expect(p.workers.filter(w => w.isNewborn)).toHaveLength(Number(enabled))
})
