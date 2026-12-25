import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { completePlowUse } from './_helpers/plow-use'
import { getCardStack } from '../../shared/cards/helpers/card-state'
import { playMinor } from './_helpers/card-regression-session'

const id = 'H018_RidingPlow'

it('stocks four fields', () => {
  const session = mixedSession(6, (_, p) => {
    p.minorHand = [id]
    p.occupationPlayed = ['A116_WoodCutter', 'A100_Curator', 'A098_StableArchitect']
    p.resources.wood = 4
  })
  expect(getCardStack(playMinor(session, id).state.players[0]!, id)).toHaveLength(4)
})

it.each([0, 1, 2])('extra plows %i across three uses', n => {
  let uses = 0
  let stack = ['field', 'field', 'field', 'field']
  for (let i = 0; i < 3; i++) {
    const session = mixedSession(i + 2, (_, p) => {
      p.minorPlayed = [id]
      p.cardStates[id] = { stack: [...stack], counters: { uses } }
    })
    const r = completePlowUse(session, session.takeAction(0, 'farmland'), id, n)
    const p = r.state.players[0]!
    uses = p.cardStates[id]?.counters?.uses ?? 0
    stack = getCardStack(p, id)
    expect(uses).toBe(n ? Math.min(2, i + 1) : 0)
    expect(stack).toHaveLength(4 - n * Math.min(2, i + 1))
    expect(p.fields).toHaveLength(1 + (i === 2 ? 0 : n))
  }
})
