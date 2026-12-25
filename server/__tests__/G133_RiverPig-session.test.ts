import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { autoAdvanceRoundEnd } from './_helpers/round-end'
import { bonusPointsOn, goodsOf } from './_helpers/single-card-session'

const id = 'G133_RiverPig'

it.each([5, 6])('before round %i adds wood to fishing only for odd rounds', round => {
  const session = mixedSession(round - 1, (s, p) => {
    p.occupationPlayed = [id]
    for (const actor of s.players) markAllWorkersUsed(s, actor)
  }, 3)
  const r = autoAdvanceRoundEnd(session)
  expect(r.state.actionSpaces.find(a => a.id === 'fishing')!.resources.wood ?? 0).toBe(round % 2)
})

it.each([[5, 0, 0], [5, 3, 2], [5, 5, 3], [2, 0, 0]])('with %i wood pays %i for %i points', (wood, pay, points) => {
  const session = mixedSession(14, (s, p) => {
    p.occupationPlayed = [id]
    p.resources.wood = wood
    for (const actor of s.players) markAllWorkersUsed(s, actor)
  }, 3)
  const r = autoAdvanceRoundEnd(session, { onChoice: i => {
    expect(wood).toBe(5)
    const options = i.request.options ?? []
    const choice = pay ? options[Number(pay === 5)]! : options.find(o => o.value === '__skip__' || o.value === '__pass__')!
    return session.resolveChoice(i.playerIndex, choice.value)
  } })
  expect(goodsOf(r).wood).toBe(wood - pay)
  expect(bonusPointsOn(r, id)).toBe(points)
})
