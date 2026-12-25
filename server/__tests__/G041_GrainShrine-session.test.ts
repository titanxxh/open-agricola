import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { autoAdvanceRoundEnd } from './_helpers/round-end'

const id = 'G041_GrainShrine'

it.each([8, 9, 10])('round %i exchange after sheep reorganization', round => {
  const session = mixedSession(round, (state, p) => {
    p.minorPlayed = [id]
    p.resources.grain = 4
    p.resources.cattle = 1
    p.houseAnimals = { '1-0': 'cattle' }
    p.fields = [2, 3].map(col => ({ row: 0, col, stacks: [{ kind: 'grain', remaining: 3 }] }))
    for (const q of state.players) markAllWorkersUsed(state, q)
  })
  const r = autoAdvanceRoundEnd(session, { onChoice: i => {
    expect(session.state.players[0]!.resources.sheep).toBe(0)
    const options = i.request.options!.filter(o => o.value !== '__skip__')
    expect(options).toHaveLength(3)
    return session.resolveChoice(0, options[2]!.value)
  } })
  const p = r.state.players[0]!
  expect(p.resources.wood).toBe(round === 9 ? 0 : 6)
  expect(p.resources.grain).toBe(round === 9 ? 6 : 1)
  expect(r.state.events.some(e => e.type === 'resource.moved' && e.sourceCardId === id && e.resources.sheep === 2)).toBe(round !== 9)
})
