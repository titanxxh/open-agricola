import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { goodsOf, ok } from './_helpers/single-card-session'
import { flOptions } from './_helpers/classic-fl'
import { resolveNonSkipChoice } from './_helpers/trigger-select'

const id = 'F024_KitchenTable'
const stored = (r: ReturnType<typeof ok>) => r.state.players[0]!.cardStates[id]?.counters?.food ?? 0
const start = (food: number, grain = 0, onCard = 0, oven = false) => mixedSession(6, (_, p) => {
  p.minorPlayed = [id]
  p.improvements = oven ? ['Major_ClayOven'] : []
  p.fields = [{ row: 0, col: 1, stacks: [] }]
  Object.assign(p.resources, { food, grain, vegetable: 0 })
  if (onCard) p.cardStates[id] = { counters: { food: onCard } }
})

it('stores food when the player turns a bake into it, even without an oven or grain', () => {
  const session = start(1)
  let r = ok(session.takeAction(0, 'grain-utilization'))
  for (let i = 0; i < 3 && stored(r) === 0 && r.interaction.stateId === 'wait' && r.interaction.request.kind === 'choice'; i++) r = ok(resolveNonSkipChoice(session, r))
  expect(stored(r)).toBe(1)
  expect(goodsOf(r).food).toBe(0)
  expect(r.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
})

it('does not open the space without food', () => {
  expect(start(0).takeAction(0, 'grain-utilization').ok).toBe(false)
})

it('does nothing when the player sows and ends the action', () => {
  const session = start(1, 1)
  let r = ok(session.takeAction(0, 'grain-utilization'))
  ok(session.resolveChoice(0, flOptions(r).find(o => o.labelKey === 'actions.sow.name')!.value))
  r = ok(session.commitSelectionChoice(0, { crops: [{ row: 0, col: 1, crop: 'grain' }] }))
  expect(flOptions(r).some(o => o.sourceCard === id)).toBe(true)
  r = ok(session.resolveChoice(0, '__done__'))
  expect(stored(r)).toBe(0)
  expect(goodsOf(r).food).toBe(1)
})

it.each([[2, 1, true, true], [0, 1, true, false], [1, 0, true, false], [1, 1, false, false]])(
  '%i stored food, %i grain, oven %s: anytime bake %s', (onCard, grain, oven, offered) => {
    const session = start(3, grain, onCard, oven)
    const action = session.getState().interaction.anytimeActions.find(a => a.id.includes(id))
    expect(!!action).toBe(offered)
    if (!offered) return
    let r = ok(session.takeAnytimeAction(0, action!.id))
    for (let i = 0; i < 3 && goodsOf(r).grain === 1; i++) {
      expect(flOptions(r).some(o => o.sourceCard === id)).toBe(false)
      r = ok(resolveNonSkipChoice(session, r))
    }
    expect(goodsOf(r)).toMatchObject({ grain: 0, food: 9 })
    expect(stored(r)).toBe(1)
  })
