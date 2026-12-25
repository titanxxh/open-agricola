import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { sessionOptions } from './_helpers/card-regression-session'
import { ok } from './_helpers/single-card-session'

const id = 'G114_Synergizer'

it.each([11, 12, 13, 14])('limits the choice to remaining rounds in round %i', round => {
  const session = mixedSession(round, (_, p) => { p.occupationPlayed = [id] })
  let r = ok(session.takeAction(0, 'farmland'))
  if (round === 11) {
    expect(sessionOptions(r)).toHaveLength(2)
    ok(session.resolveChoice(0, sessionOptions(r)[1]!.value))
  }
  r = ok(session.commitSelectionChoice(0, { tile: { row: 0, col: 0 } }))
  const future = r.state.futureMeeples.filter(entry => entry.cardId === id)
  expect(future).toHaveLength(Number(round !== 14))
  if (round !== 14) expect(future[0]).toMatchObject({
    round: round === 11 ? 14 : round + 1, resources: round === 11 ? { vegetable: 1 } : { grain: 1 },
  })
})
