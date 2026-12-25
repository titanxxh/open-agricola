import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { autoAdvanceRoundEnd } from './_helpers/round-end'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { goodsOf } from './_helpers/single-card-session'

const id = 'G080_Magnet'

it.each([[2, 0, 1], [2, 2, 2], [0, 0, 0], [2, 2, 0]])('quarries %i and %i offer %i choices', (west, east, count) => {
  const stone = west && !count ? 1 : 0
  const session = mixedSession(12, (state, p) => {
    p.minorPlayed = [id]
    p.resources.stone = stone
    state.actionSpaces.find(s => s.id === 'western-quarry')!.resources.stone = west
    state.actionSpaces.find(s => s.id === 'eastern-quarry')!.resources.stone = east
    for (const q of state.players) markAllWorkersUsed(state, q)
  })
  let offers = 0
  const r = autoAdvanceRoundEnd(session, { onChoice: i => {
    const choices = i.request.options!.filter(o => o.value !== '__skip__')
    offers += choices.length
    return session.resolveChoice(0, choices.at(-1)!.value)
  } })
  expect(offers).toBe(count)
  expect(goodsOf(r).stone).toBe(stone + Number(count > 0))
  expect(r.state.events.filter(e => e.type === 'resource.moved' && e.sourceCardId === id)).toHaveLength(Number(count > 0))
})
