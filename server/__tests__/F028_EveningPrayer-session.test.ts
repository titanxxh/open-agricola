import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { playMinor, sessionOptions } from './_helpers/card-regression-session'
import { resolveNonSkipChoice, resolveSkipChoice } from './_helpers/trigger-select'
import { goodsOf, ok } from './_helpers/single-card-session'

const id = 'F028_EveningPrayer'

it.each([[0, 2, 0], [1, 2, 1], [2, 2, 1], [2, 2, 2], [2, 1, 1], [2, 0, 0]])('fields %i food %i play %i', (fields, food, plays) => {
  const session = mixedSession(6, (_, p) => {
    p.minorHand = [id]
    p.occupationHand = ['F114_GardeningEnthusiast', 'A116_WoodCutter']
    p.fields = Array.from({ length: fields }, (_, col) => ({ row: 0, col, stacks: [] }))
    p.resources.food = food
  })
  let r = ok(playMinor(session, id))
  for (let i = 0; i < plays; i++) {
    r = ok(resolveNonSkipChoice(session, r))
    if (sessionOptions(r).some(o => o.value.includes('_') && !o.value.startsWith('__'))) r = ok(resolveNonSkipChoice(session, r))
  }
  if (fields === 2 && food === 2 && plays === 1) r = ok(resolveSkipChoice(session, r))
  expect(r.state.players[0]!.occupationPlayed).toHaveLength(plays)
  expect(goodsOf(r).food).toBe(food - plays)
  expect(r.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
})
