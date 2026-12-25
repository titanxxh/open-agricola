import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { grantGuest } from '../../shared/domain/guests'
import { autoAdvanceRoundEnd } from './_helpers/round-end'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { goodsOf } from './_helpers/single-card-session'

const id = 'F051_Necklace'

it.each(['linked', 'guest', 'moved', 'adjacent', 'opponent'])('adjacency at return home with %s', mode => {
  const session = mixedSession(2, (state, p, q) => {
    p.minorPlayed = [id]
    const guest = mode === 'guest' ? grantGuest(p, { round: 2, sourceCardId: 'CI073_Guest' }) : undefined
    const workerId = mode === 'guest' ? guest!.id : p.workers[mode === 'linked' ? 0 : 1]!.id
    state.actionSpaces.find(s => s.id === 'forest')!.takenBy = [{ playerId: p.id, workerId: p.workers[0]!.id }]
    state.actionSpaces.find(s => s.id === (mode === 'moved' ? 'fishing' : 'clay-pit'))!.takenBy =
      [{ playerId: mode === 'opponent' ? q.id : p.id, workerId }]
    markAllWorkersUsed(state, p)
    markAllWorkersUsed(state, q)
  })
  const r = autoAdvanceRoundEnd(session)
  expect(r.state.round).toBe(3)
  expect(goodsOf(r).food).toBe(mode === 'guest' || mode === 'adjacent' ? 11 : 10)
})
