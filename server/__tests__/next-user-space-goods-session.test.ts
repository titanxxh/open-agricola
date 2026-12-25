import { expect, it } from 'vitest'
import type { PlayerState } from '../../shared/contract/types'
import { mixedSession } from './_helpers/classic-mixed-session'
import { goodsOf, ok } from './_helpers/single-card-session'
import { resolveNonSkipChoice } from './_helpers/trigger-select'

const PLOW = 'F019_GroundPickaxePlow'
const WORKER = 'G119_TimberWorker'
const DAYCARE = 'H028_DaycareCenter'

const own = (player: PlayerState, ...ids: string[]) => {
  for (const id of ids) (id === WORKER ? player.occupationPlayed : player.minorPlayed).push(id)
}
const spaceOf = (r: ReturnType<typeof ok>, id: string) => r.state.actionSpaces.find(space => space.id === id)!

it.each([
  [PLOW, 'wood', 0], [PLOW, 'wood', 1], [DAYCARE, 'wood', 0], [DAYCARE, 'wood', 1], [WORKER, 'food', 0],
] as const)('%s: the next user takes the %s, owner seat %i', (id, good, owner) => {
  const session = mixedSession(6, (s, p) => {
    own(s.players[owner]!, id)
    Object.assign(p.resources, { wood: 0, food: 0, grain: 0 })
    s.actionSpaces.find(space => space.id === 'grain-seeds')!.resources[good] = 2
  })
  const r = ok(session.takeAction(0, 'grain-seeds'))
  expect(goodsOf(r)).toMatchObject({ grain: 1, [good]: 2 })
  expect(spaceOf(r, 'grain-seeds').resources[good]).toBe(0)
})

it('leaves goods alone when no such card is in play', () => {
  const session = mixedSession(6, (s, p) => {
    p.resources.wood = 0
    s.actionSpaces.find(space => space.id === 'grain-seeds')!.resources.wood = 1
  })
  const r = ok(session.takeAction(0, 'grain-seeds'))
  expect(goodsOf(r).wood).toBe(0)
  expect(spaceOf(r, 'grain-seeds').resources.wood).toBe(1)
})

it('two cards in play hand the goods over once', () => {
  const session = mixedSession(6, (s, p, q) => {
    own(p, PLOW)
    own(q, DAYCARE)
    p.resources.wood = 0
    s.actionSpaces.find(space => space.id === 'grain-seeds')!.resources.wood = 1
  })
  const r = ok(session.takeAction(0, 'grain-seeds'))
  expect(r.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
  expect(goodsOf(r)).toMatchObject({ grain: 1, wood: 1 })
  expect(spaceOf(r, 'grain-seeds').resources.wood).toBe(0)
})

it('an accumulation space pays out through its own collection', () => {
  const session = mixedSession(6, (s, p) => {
    own(p, PLOW)
    p.resources.wood = 0
    p.resources.reed = 0
    Object.assign(s.actionSpaces.find(space => space.id === 'reed-bank')!.resources, { reed: 1, wood: 1 })
  })
  expect(goodsOf(ok(session.takeAction(0, 'reed-bank')))).toMatchObject({ reed: 1, wood: 1 })
})

it.each([0, 1])('%i food on Lessons decides whether the visitor can pay for it', food => {
  const session = mixedSession(6, (s, p, q) => {
    own(q, WORKER)
    p.occupationPlayed = ['A098_StableArchitect']
    p.occupationHand = ['A116_WoodCutter']
    p.resources.food = 0
    s.actionSpaces.find(space => space.id === 'lessons')!.resources.food = food
  })
  let r = session.takeAction(0, 'lessons')
  expect(r.ok).toBe(food === 1)
  if (!food) return
  for (let i = 0; i < 3 && r.interaction.stateId === 'wait' && r.interaction.request.kind === 'choice'; i++) r = resolveNonSkipChoice(session, r)
  expect(ok(r).state.players[0]!.occupationPlayed).toContain('A116_WoodCutter')
  expect(goodsOf(r).food).toBe(0)
  expect(spaceOf(r, 'lessons').resources.food).toBe(0)
})

it('goods do not open an action that is still impossible after taking them', () => {
  const session = mixedSession(6, (s, p, q) => {
    own(q, PLOW)
    p.occupationHand = ['__test_placeholder__']
    s.actionSpaces.find(space => space.id === 'lessons')!.resources.wood = 1
  })
  expect(session.takeAction(0, 'lessons').ok).toBe(false)
})

it('Timber Worker leaves its own food on the space it just used', () => {
  const session = mixedSession(6, (_, p) => {
    own(p, WORKER)
    Object.assign(p.resources, { food: 1, wood: 0 })
  })
  const r = ok(resolveNonSkipChoice(session, ok(session.takeAction(0, 'grain-seeds'))))
  expect(goodsOf(r)).toMatchObject({ food: 0, wood: 1, grain: 1 })
  expect(spaceOf(r, 'grain-seeds').resources.food).toBe(1)
})

it.each([0, 1])('Daycare Center takes %i older wood from Lessons and leaves the wood it pays', older => {
  const session = mixedSession(12, (s, p, q) => {
    own(p, DAYCARE)
    p.occupationHand = ['A116_WoodCutter']
    q.occupationHand = ['A116_WoodCutter']
    p.rooms = 3
    p.roomTiles.push({ row: 0, col: 0 })
    p.resources.wood = 1
    s.actionSpaces.find(space => space.id === 'lessons')!.resources.wood = older
  })
  let r = resolveNonSkipChoice(session, session.takeAction(0, 'wish-children'))
  for (let i = 0; i < 3 && r.interaction.stateId === 'wait' && r.interaction.request.kind === 'choice'; i++) r = resolveNonSkipChoice(session, r)
  expect(ok(r).state.players[0]!.occupationPlayed).toContain('A116_WoodCutter')
  expect(goodsOf(r).wood).toBe(older)
  expect(spaceOf(r, 'lessons').resources.wood).toBe(1)
})
