import { expect, it } from 'vitest'
import { mixedSession, revealSpace } from './_helpers/classic-mixed-session'
import { createPlayerActionSpaces } from '../../shared/cards/player-action-space'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { autoAdvanceRoundEnd } from './_helpers/round-end'
import { resolveNonSkipChoice } from './_helpers/trigger-select'

const id = 'H021_LoveGarden'

it.each(['all', 'private empty', 'no room', 'ordinary empty', 'Visionary blocks'])('occupied %s', mode => {
  const session = mixedSession(5, (s, p, q) => {
    p.minorPlayed = [id]
    p.occupationPlayed = ['E151_DeliveryNurse']
    if (mode === 'Visionary blocks') p.occupationPlayed.push('E155_Visionary')
    q.occupationPlayed = ['D127_HardworkingMan']
    revealSpace(s, 'wish-children')
    s.actionSpaces.push(...createPlayerActionSpaces(s))
    if (mode !== 'no room') { p.roomTiles.push({ row: 0, col: 0 }); p.rooms++ }
    else Object.assign(p.resources, { sheep: 1, boar: 1, cattle: 1 })
    for (const [i, key] of ['wish-children', 'farm-expansion', 'D127_HardworkingMan'].entries()) {
      if (mode === 'private empty' && i === 2 || mode === 'ordinary empty' && i === 1) continue
      s.actionSpaces.find(a => a.id === key)!.takenBy = [{ playerId: i < 2 ? p.id : q.id, workerId: i === 1 ? '2' : '1' }]
    }
    for (const actor of s.players) markAllWorkersUsed(s, actor)
  })
  let prompts = 0
  const r = autoAdvanceRoundEnd(session, { onChoice: () => {
    prompts++
    return resolveNonSkipChoice(session, session.getState())
  } })
  expect(prompts).toBe(Number(mode === 'all'))
  expect(r.state.players[0]!.workers.filter(w => w.isActive)).toHaveLength(mode === 'all' ? 3 : 2)
})
