import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { autoAdvanceRoundEnd } from './_helpers/round-end'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { resolveNonSkipChoice } from './_helpers/trigger-select'
import { playOccupation } from './_helpers/card-play-lifecycle'
import { getStoredResource, setStoredResource } from '../../shared/cards/helpers/card-storage'
import { sessionOptions } from './_helpers/card-regression-session'
import { goodsOf, ok } from './_helpers/single-card-session'

const id = 'G090_FieldBarterer'

it('can store four distinct materials only once', () => {
  const session = mixedSession(6, (_, p) => {
    p.occupationHand = [id]
    Object.assign(p.resources, { wood: 2, stone: 1, clay: 1, reed: 1 })
  })
  const r = playOccupation(session, id)
  const opts = sessionOptions(r).filter(o => o.value !== '__skip__')
  expect(opts).toHaveLength(15)
  const bought = session.resolveChoice(0, opts[14]!.value)
  ok(bought)
  expect(bought.state.players[0]!.cardStates[id]?.counters).toMatchObject({ wood: 1, stone: 1, clay: 1, reed: 1 })
  expect(goodsOf(bought)).toMatchObject({ wood: 1, stone: 0, clay: 0, reed: 0 })
})

it.each(['full', 'empty card', 'plow'])('harvest on %s', mode => {
  const session = mixedSession(4, (s, p) => {
    p.occupationPlayed = [id]
    if (mode !== 'empty card') setStoredResource(p, id, 'stone', 1)
    if (mode === 'full') {
      for (let row = 0; row < 3; row++) for (let col = row === 0 ? 0 : 1; col < 5; col++) p.fields.push({ row, col, stacks: [] })
    }
    for (const q of s.players) markAllWorkersUsed(s, q)
  })
  const r = autoAdvanceRoundEnd(session, { onChoice: i => i.request.kind === 'farm-select'
    ? session.commitSelectionChoice(0, { tile: { row: 0, col: 2 } }) : resolveNonSkipChoice(session, session.getState()) })
  const p = r.state.players[0]!
  expect(getStoredResource(p, id, 'stone')).toBe(Number(mode === 'full'))
  expect(p.fields).toHaveLength(mode === 'full' ? 13 : Number(mode === 'plow'))
})
