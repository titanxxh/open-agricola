import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { autoAdvanceRoundEnd } from './_helpers/round-end'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { resolveNonSkipChoice } from './_helpers/trigger-select'
import { goodsOf } from './_helpers/single-card-session'

const id = 'F026_Baguette'

it.each(['oven', 'no wood', 'no grain', 'no oven', 'previous bake'])('bake at feeding with %s', mode => {
  const session = mixedSession(4, (state, p) => {
    p.minorPlayed = [id]
    if (mode === 'previous bake') p.occupationPlayed = ['C107_Baker']
    if (mode !== 'no oven') p.improvements = ['Major_ClayOven']
    p.resources.grain = mode === 'no grain' ? 0 : 1
    p.resources.wood = mode === 'no wood' ? 0 : 1
    for (const q of state.players) markAllWorkersUsed(state, q)
  })
  const r = autoAdvanceRoundEnd(session, { onChoice: i => {
    const baker = i.request.options?.find(o => o.value === 'C107_Baker')
    return baker ? session.resolveChoice(0, baker.value) : resolveNonSkipChoice(session, session.getState())
  } })
  expect(goodsOf(r)).toMatchObject({
    wood: mode === 'oven' || mode === 'no wood' ? 0 : 1,
    grain: mode === 'no wood' || mode === 'no oven' ? 1 : 0,
    food: mode === 'oven' || mode === 'previous bake' ? 11 : 6,
  })
})

it.each([0, 1])('can bake with grain from Potter Ceramics with %i clay', clay => {
  const session = mixedSession(4, (s, p) => {
    p.minorPlayed = [id, 'D066_PotterCeramics']
    p.improvements = ['Major_ClayOven']
    Object.assign(p.resources, { wood: 1, grain: 0, clay })
    for (const q of s.players) markAllWorkersUsed(s, q)
  })
  const r = autoAdvanceRoundEnd(session, { onChoice: () => resolveNonSkipChoice(session, session.getState()) })
  expect(goodsOf(r)).toMatchObject({ grain: 0, clay: 0, wood: 1 - clay, food: clay ? 11 : 6 })
})
