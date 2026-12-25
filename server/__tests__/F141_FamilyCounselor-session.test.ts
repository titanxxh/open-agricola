import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { markAllWorkersUsed, setActiveWorkerCount } from '../../shared/domain/player'
import { autoAdvanceRoundEnd } from './_helpers/round-end'

const id = 'F141_FamilyCounselor'

it.each(['two', 'extension', 'three', 'four', 'wrong'])('adult positions on the main board %s', mode => {
  const session = mixedSession(6, (s, p) => {
    p.occupationPlayed = [id]
    const targets = mode === 'two' ? ['meeting-place', 'forest'] : mode === 'extension' ? ['copse', 'forest']
      : mode === 'three' ? ['forest', 'fishing', 'reed-bank']
        : ['forest', 'fishing', 'reed-bank', mode === 'wrong' ? 'farmland' : 'clay-pit']
    setActiveWorkerCount(p, targets.length)
    for (const actor of s.players) markAllWorkersUsed(s, actor)
    targets.forEach((key, i) => s.actionSpaces.find(a => a.id === key)!.takenBy.push({ playerId: p.id, workerId: p.workers[i]!.id }))
  }, 4)
  const p = autoAdvanceRoundEnd(session).state.players[0]!
  expect(p.resources).toMatchObject({ food: mode === 'two' ? 11 : 10, grain: Number(mode === 'three'), vegetable: Number(mode === 'four') })
})
