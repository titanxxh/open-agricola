import { expect, it, onTestFinished } from 'vitest'
import { createWorkSession } from './_helpers/session-fixtures'
import { mixedSession } from './_helpers/classic-mixed-session'
import { markAllWorkersUsed, newbornCount, workersAvailable } from '../../shared/domain/player'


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
    expect(p.cardStates[id]?.extraData?.heldWorkerId).toBe(mode === 'work' ? babies[0]!.id : undefined)
    expect(r.state.actionSpaces.some(s => s.takenBy.some(w => w.playerId === p.id && w.workerId === babies[0]!.id))).toBe(false)
  }
})

it.each([false, true])('makes a harvest newborn available next round with Adoptive Parents %s', withParents => {
  const session = mixedSession(7, (state, p) => {
    p.occupationPlayed = withParents ? [id, 'A092_AdoptiveParents'] : [id]
    p.roomTiles.push({ row: 0, col: 0 })
    p.rooms++
    p.resources.food = 9
    for (const q of state.players) markAllWorkersUsed(state, q)
  })
  expect(session.performRoundEnd().state.roundPhase).toBe('harvest')
  const r = session.takeAnytimeAction(0, id + '-grow')
  expect(r.ok, r.error).toBe(true)
  expect(r.state.round).toBe(8)
  expect(r.state.roundPhase).toBe('work')
  const player = r.state.players[0]!
  expect(player.resources.food).toBe(1)
  expect(newbornCount(player)).toBe(0)
  expect(player.cardStates[id]?.extraData?.heldWorkerId).toBeUndefined()
  expect(workersAvailable(r.state, player)).toBe(3)
})

it('counts a harvest newborn at home for Moor heating before it becomes an adult', () => {
  const session = createWorkSession({
    seed: 77,
    options: { playerCount: 2, enableFarmersOfTheMoor: true },
    configure(state) {
      state.round = 7
      for (const p of state.players) {
        Object.assign(p.resources, { food: 14, wood: 0, fuel: 0 })
        markAllWorkersUsed(state, p)
      }
      const player = state.players[0]!
      player.roomTiles.push({ row: 0, col: 0 })
      player.rooms++
      player.occupationPlayed = [id]
    },
  })
  onTestFinished(() => session.dispose())
  expect(session.performRoundEnd().state.roundPhase).toBe('harvest')
  const growth = session.takeAnytimeAction(0, id + '-grow')
  expect(growth.ok, growth.error).toBe(true)
  expect(growth.state.players[0]!.resources.food).toBe(6)
  expect(newbornCount(growth.state.players[0]!)).toBe(1)
  expect(growth.interaction.request).toMatchObject({ kind: 'heating', maxNewSickWorkers: 3 })
  const payment = session.resolveChoice(0, 'confirm', { fuelUsed: 0, selections: [] })
  expect(payment.ok, payment.error).toBe(true)
  expect(payment.state.players[0]!.sickWorkerIds).toHaveLength(3)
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
