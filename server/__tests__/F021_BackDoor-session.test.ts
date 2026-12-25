import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { playMinor } from './_helpers/card-regression-session'
import { resolveNonSkipChoice, resolveSkipChoice } from './_helpers/trigger-select'
import { setActiveWorkerCount } from '../../shared/domain/player'
import { ok } from './_helpers/single-card-session'

const id = 'F021_BackDoor'

it.each([
  ['accept', 9], ['decline', 9], ['no room', 9], ['last worker', 9], ['empty', 9],
  ['mixed', 9], ['mixed accept', 9], ['own only', 9], ['hidden', 1],
  ['Visionary blocks', 9], ['Visionary expires', 11],
] as const)('wish for children %s in round %i', (mode, round) => {
  const accept = mode === 'accept' || mode === 'Visionary expires' || mode === 'mixed accept'
  const alreadyPlaced = mode === 'mixed' || mode === 'mixed accept' || mode === 'own only'
  const session = mixedSession(round, (state, p, q) => {
    p.minorHand = [id]
    if (mode.startsWith('Visionary')) p.occupationPlayed = ['E155_Visionary']
    const wish = state.actionSpaces.find(s => s.id === 'wish-children')!
    if (mode !== 'empty' && mode !== 'own only') wish.takenBy.push({ playerId: q.id, workerId: q.workers[0]!.id })
    if (alreadyPlaced) {
      setActiveWorkerCount(p, 3)
      p.workers[2]!.placed = true
      wish.takenBy.push({ playerId: p.id, workerId: p.workers[2]!.id })
    }
    if (mode === 'last worker') state.actionSpaces.find(s => s.id === 'forest')!.takenBy.push({ playerId: p.id, workerId: p.workers[1]!.id })
    if (mode !== 'no room') p.roomTiles.push({ row: 0, col: 0 })
    if (alreadyPlaced) p.roomTiles.push({ row: 0, col: 1 })
    p.rooms = p.roomTiles.length
  })
  let r = playMinor(session, id)
  ok(r)
  expect(r.state.players[0]!.minorPlayed.includes(id)).toBe(mode !== 'hidden')
  if (mode === 'hidden') return
  if (accept) r = resolveNonSkipChoice(session, r)
  if (mode === 'mixed' || mode === 'decline') r = resolveSkipChoice(session, r)
  ok(r)
  const owner = r.state.players[0]!
  expect(owner.workers.filter(w => w.isActive)).toHaveLength((alreadyPlaced ? 3 : 2) + Number(accept))
  if (alreadyPlaced) {
    const wish = r.state.actionSpaces.find(space => space.id === 'wish-children')!
    const adults = owner.workers.filter(w => w.isActive && !w.isNewborn)
    expect(wish.takenBy.filter(ref => ref.playerId === owner.id && adults.some(w => w.id === ref.workerId)))
      .toHaveLength(accept ? 2 : 1)
  }
  expect(r.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
})
