import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { autoAdvanceRoundEnd } from './_helpers/round-end'
import { markAllWorkersUsed } from '../../shared/domain/player'

const id = 'G106_BalanceFarmer'

it.each([[1, 1, 2, 2, 1], [0, 0, 0, 0, 0], [0, 1, 2, 3, 0], [3, 2, 2, 2, 2], [4, 4, 4, 4, 3]])(
  'one largest positive group among %i %i %i %i gives %i', (wood, clay, reed, stone, food) => {
    const session = mixedSession(6, (s, p) => {
      p.occupationPlayed = [id]
      Object.assign(p.resources, { wood, clay, reed, stone })
      for (const actor of s.players) markAllWorkersUsed(s, actor)
    })
    const r = autoAdvanceRoundEnd(session)
    expect(r.state.players[0]!.resources.food).toBe(10 + food)
    expect(r.state.players[1]!.resources.food).toBe(10)
  },
)
