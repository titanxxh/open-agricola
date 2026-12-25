import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { playMinor } from './_helpers/card-regression-session'
import { flOptions } from './_helpers/classic-fl'
import { goodsOf, ok } from './_helpers/single-card-session'

const id = 'G008_EducatedSheep'

it.each(['wood', 'clay', 'no stable'])('pick %s before stable', mode => {
  const session = mixedSession(7, (_, p) => {
    p.minorHand = [id]
    p.resources.sheep = 1
    if (mode === 'no stable') p.supplyTokensConsumed = { stable: 4 }
  })
  let r = playMinor(session, id)
  const options = () => flOptions(r).filter(o => !o.disabled)
  expect(options()).toHaveLength(3)
  r = session.resolveChoice(0, options().at(-1)!.value)
  expect(options()).toHaveLength(4)
  r = session.resolveChoice(0, options()[Number(mode === 'clay')]!.value)
  expect(options()).toHaveLength(mode === 'wood' ? 3 : 2)
  r = session.resolveChoice(0, options().at(-1)!.value)
  if (mode === 'wood') r = session.commitSelectionChoice(0, { stables: [{ row: 0, col: 2 }] })
  ok(r)
  expect(r.state.players[0]!.stableTiles).toHaveLength(Number(mode === 'wood'))
  expect(goodsOf(r)).toMatchObject({ wood: Number(mode === 'no stable'), food: mode === 'wood' ? 10 : 12 })
  expect(r.state.players[1]!.minorHand).toContain(id)
})
