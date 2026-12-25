import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { readCardExtraData } from '../../shared/cards/helpers/card-state'
import { goodsOf } from './_helpers/single-card-session'

const id = 'G069_GreenPepperPatch'

it.each(['patch', 'ordinary', 'stack', 'grain'])('sow %s', mode => {
  const session = mixedSession(6, (_, p) => {
    p.minorPlayed = mode === 'stack' ? [id, 'H070_PotatoDibber'] : [id]
    p.resources.vegetable = 2
    p.resources.grain = 1
    p.fields = [{ row: 0, col: 2, stacks: [] }]
  })
  expect(session.takeAction(0, 'grain-utilization').ok).toBe(true)
  const ordinary = { row: 0, col: 2, crop: 'vegetable' as const }
  const patch = { row: -1, col: 7069, crop: 'vegetable' as const }
  const r = session.commitSelectionChoice(0, {
    crops: mode === 'ordinary' ? [ordinary] : mode === 'grain' ? [{ ...patch, crop: 'grain' }] : [ordinary, patch],
  })
  expect(r.ok, r.error).toBe(mode !== 'grain')
  const planted = mode === 'patch' || mode === 'stack'
  expect(goodsOf(r).food).toBe(planted ? 11 : 10)
  if (planted) expect(readCardExtraData(r.state.players[0]!, id, 'cardFieldStacks'))
    .toEqual([{ crop: 'vegetable', remaining: mode === 'stack' ? 4 : 3 }])
})
