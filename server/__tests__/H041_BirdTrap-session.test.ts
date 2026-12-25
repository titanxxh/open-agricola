import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { autoAdvanceRoundEnd } from './_helpers/round-end'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { resolveNonSkipChoice, resolveSkipChoice } from './_helpers/trigger-select'

const id = 'H041_BirdTrap'

it.each(['empty', 'dual', 'skip', 'last', 'one spare'])('one extra from %s', mode => {
  const session = mixedSession(4, (s, p) => {
    p.minorPlayed = [id, 'G071_DualField']
    if (mode !== 'empty') p.cardStates.G071_DualField = { extraData: { cardFieldStacks: [
      { crop: 'grain', remaining: mode === 'last' ? 1 : 3 },
      { crop: 'vegetable', remaining: mode === 'last' || mode === 'one spare' ? 1 : 2 },
    ] } }
    for (const q of s.players) markAllWorkersUsed(s, q)
  })
  let prompts = 0
  const r = autoAdvanceRoundEnd(session, { onChoice: () => {
    prompts++
    return mode === 'skip' ? resolveSkipChoice(session, session.getState()) : resolveNonSkipChoice(session, session.getState())
  } })
  const p = r.state.players[0]!
  expect(p.resources.food).toBe(7)
  expect(p.resources.grain + p.resources.vegetable).toBe(mode === 'empty' ? 0 : mode === 'last' || mode === 'skip' ? 2 : 3)
  expect(prompts).toBe(Number(mode !== 'empty' && mode !== 'last'))
})

it.each([true, false])('offers the layer under the last grain, accepted %s', accept => {
  const session = mixedSession(4, (s, p) => {
    p.minorPlayed = [id]
    p.fields = [{ row: 0, col: 1, stacks: [{ kind: 'vegetable', remaining: 1 }, { kind: 'grain', remaining: 1 }] }]
    for (const player of s.players) markAllWorkersUsed(s, player)
  })
  let prompts = 0
  const r = autoAdvanceRoundEnd(session, { onChoice: () => {
    prompts++
    return accept ? resolveNonSkipChoice(session, session.getState()) : resolveSkipChoice(session, session.getState())
  } })
  const p = r.state.players[0]!
  expect(prompts).toBe(1)
  expect(p.resources).toMatchObject({ food: 7, grain: 1, vegetable: Number(accept) })
  expect(p.fields[0]!.stacks).toEqual(accept ? [] : [{ kind: 'vegetable', remaining: 1 }])
})
