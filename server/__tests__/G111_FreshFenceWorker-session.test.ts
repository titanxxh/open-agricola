import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { autoAdvanceRoundEnd } from './_helpers/round-end'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { resolveNonSkipChoice } from './_helpers/trigger-select'

const id = 'G111_FreshFenceWorker'

it.each([1, 2, 3, 4, 5])('counts the sown empty pasture among %i', count => {
  const session = mixedSession(6, (s, p) => {
    p.occupationPlayed = [id]
    p.minorPlayed = ['B072_LoveforAgriculture']
    p.pastures = Array.from({ length: count }, (_, col) => ({
      id: String(col), tiles: [{ row: 0, col }], animalType: null, animalCount: 0,
    }))
    p.cardStates.B072_LoveforAgriculture = { extraData: { farmyardFields: [
      { row: 0, col: 0, stacks: [{ kind: 'grain', remaining: 2 }] },
    ] } }
    for (const actor of s.players) markAllWorkersUsed(s, actor)
  })
  const r = autoAdvanceRoundEnd(session, { onChoice: i => {
    expect(count).toBe(5)
    expect(i.request.options).toHaveLength(3)
    return resolveNonSkipChoice(session, session.getState())
  } })
  expect(r.state.players[0]!.resources).toMatchObject({
    food: count === 1 ? 11 : 10, sheep: Number(count === 3 || count === 5), grain: Number(count === 4),
  })
})
