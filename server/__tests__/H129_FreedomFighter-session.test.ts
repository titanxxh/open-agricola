import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { playOccupation } from './_helpers/card-play-lifecycle'
import { confirmTurns } from './_helpers/classic-fl'
import { resolveNonSkipChoice } from './_helpers/trigger-select'
import { goodsOf } from './_helpers/single-card-session'

const id = 'H129_FreedomFighter'

it.each([0, 1, 2, 4])('first occupation still pays two with %i food', food => {
  const session = mixedSession(4, (_, p) => { p.occupationHand = [id]; p.resources.food = food })
  let r = playOccupation(session, id)
  if (r.interaction.stateId === 'wait' && r.interaction.request.kind === 'choice') r = resolveNonSkipChoice(session, r)
  expect(goodsOf(r)).toMatchObject({ food: Math.max(0, food - 2), begging: Math.max(0, 2 - food) })
  expect(r.state.players[0]!.cardStates[id]?.extraData?.through).toBe(4)
  if (food === 4) {
    confirmTurns(session, r)
    confirmTurns(session, session.takeAction(1, 'day-laborer'))
    expect(session.takeAction(0, 'day-laborer').ok).toBe(true)
  }
})

it.each(['own', 'expired', 'active'])('occupation grant %s', mode => {
  const session = mixedSession(mode === 'expired' ? 5 : 4, (s, p, q) => {
    p.occupationPlayed = [id]
    p.cardStates[id] = { extraData: { through: 4 } }
    s.actionSpaces.find(a => a.id === 'day-laborer')!.takenBy = [{ playerId: mode === 'own' ? p.id : q.id, workerId: '1' }]
  })
  expect(session.takeAction(0, 'day-laborer').ok).toBe(mode === 'active')
})
