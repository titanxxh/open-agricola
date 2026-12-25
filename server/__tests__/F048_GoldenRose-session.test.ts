import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { playMinor } from './_helpers/card-regression-session'
import { playOccupation } from './_helpers/card-play-lifecycle'
import { resolveNonSkipChoice } from './_helpers/trigger-select'

const id = 'F048_GoldenRose'

it.each(['D075_WoodField', 'A022_Telegram'])('apply maximum discount for %s', target => {
  const session = mixedSession(6, (_, p) => { p.minorPlayed = [id]; p.occupationPlayed = ['A116_WoodCutter']; p.minorHand = [target] })
  const r = playMinor(session, target)
  expect(r.ok).toBe(true)
  expect(r.state.players[0]!.minorPlayed).toContain(target)
  expect(r.state.players[0]!.resources.food).toBe(10)
  expect(r.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
})

it('waives the usual lessons fee with no food in supply', () => {
  const session = mixedSession(6, (_, p) => {
    p.minorPlayed = [id]
    p.occupationPlayed = ['A116_WoodCutter']
    p.occupationHand = ['F114_GardeningEnthusiast']
    p.resources.food = 0
  })
  const r = playOccupation(session, 'F114_GardeningEnthusiast')
  expect(r.state.players[0]!.occupationPlayed).toContain('F114_GardeningEnthusiast')
  expect(r.state.players[0]!.resources.food).toBe(0)
})

it('free lesson leaves personal food cost intact', () => {
  const session = mixedSession(12, (_, p) => { p.minorPlayed = [id]; p.occupationHand = ['C127_Lover'] })
  let r = playOccupation(session, 'C127_Lover')
  if (r.interaction.stateId === 'wait' && r.interaction.request.kind === 'choice') r = resolveNonSkipChoice(session, r)
  expect(r.state.players[0]!.resources.food).toBe(8)
})

it.each([false, true])('planted prerequisite %s', planted => {
  const session = mixedSession(6, (_, p) => {
    p.minorHand = [id]
    if (planted) p.fields = [{ row: 0, col: 1, stacks: [{ kind: 'grain', remaining: 1 }] }]
  })
  expect(playMinor(session, id).state.players[0]!.minorPlayed.includes(id)).toBe(planted)
})
