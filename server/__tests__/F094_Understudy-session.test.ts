import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { goodsOf, ok } from './_helpers/single-card-session'
import { setActiveWorkerCount, setWorkersAtHome } from '../../shared/domain/player'

const id = 'F094_Understudy'
const start = (space: string, seats: number[], owner = 0) => mixedSession(6, (s, p) => {
  s.players[owner]!.occupationPlayed = [id]
  setActiveWorkerCount(p, 4)
  setWorkersAtHome(s, p, 4)
  s.actionSpaces.find(a => a.id === space)!.takenBy = seats.map((seat, i) => {
    const worker = s.players[seat]!.workers[seat ? 0 : 3 - i]!
    worker.isAvailable = false
    return { playerId: s.players[seat]!.id, workerId: worker.id }
  })
})

it('adds a second person, but not a third', () => {
  const session = start('day-laborer', [0])
  const r = ok(session.takeAction(0, 'day-laborer'))
  expect(goodsOf(r).food).toBe(12)
  expect(r.state.actionSpaces.find(a => a.id === 'day-laborer')!.takenBy).toHaveLength(2)
  expect(session.getActionAvailability(0)['day-laborer']).toBe(false)
})

it.each([
  ['day-laborer', [1], 0], ['day-laborer', [0, 0], 0], ['day-laborer', [0, 1], 0], ['meeting-place', [0], 0], ['day-laborer', [0], 1],
] as const)('%s occupied by %j stays closed (owner %i)', (space, seats, owner) => {
  expect(start(space, [...seats], owner).takeAction(0, space).ok).toBe(false)
})

it('counts a newborn as the second person', () => {
  const session = start('wish-children', [])
  const p = session.state.players[0]!
  p.rooms = 5
  p.roomTiles = [[0, 0], [1, 0], [2, 0], [0, 1], [1, 1]].map(([row, col]) => ({ row: row!, col: col! }))
  expect(ok(session.takeAction(0, 'wish-children')).state.actionSpaces.find(a => a.id === 'wish-children')!.takenBy).toHaveLength(2)
  expect(session.takeAction(0, 'wish-children').ok).toBe(false)
})
