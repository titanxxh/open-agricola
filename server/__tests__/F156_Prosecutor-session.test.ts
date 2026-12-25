import { readCardResourceStats } from '../../shared/cards/helpers/card-state'
import { flOptions } from './_helpers/classic-fl'
import { expect, it } from 'vitest'
import { resolveNonSkipChoice } from './_helpers/trigger-select'
import { mixedSession } from './_helpers/classic-mixed-session'
import { playMinor } from './_helpers/card-regression-session'
import { playImprovement } from './_helpers/card-play-lifecycle'
import { ok } from './_helpers/single-card-session'

const id = 'F156_Prosecutor'

it.each([1, 2, 3, 4])('discount against %i richer opponents', ahead => {
  const session = mixedSession(6, (s, p) => {
    p.occupationPlayed = [id]
    p.resources.wood = ahead === 1 ? 2 : 4 - ahead
    p.minorHand = ['G043_FoodStorehouse']
    for (const other of s.players.slice(1, ahead + 1)) other.minorPlayed = ['G071_DualField']
  }, 5)
  const target = 'G043_FoodStorehouse'
  let r = playMinor(session, target)
  if (ahead === 4) {
    expect(r.interaction).toMatchObject({ promptKey: "prompt.selectPayment" })
    r = resolveNonSkipChoice(session, r)
  }
  const p = r.state.players[0]!
  expect(p.minorPlayed.includes(target), JSON.stringify(r.interaction).slice(0, 750)).toBe(ahead > 1)
  expect(p.resources.wood).toBe(ahead === 1 ? 2 : 0)
})

it('takes three stones off a Well', () => {
  const session = mixedSession(6, (s, p) => {
    p.occupationPlayed = [id]
    p.resources.wood = 1
    for (const other of s.players.slice(1)) other.minorPlayed = ['G071_DualField']
  }, 5)
  const p = playImprovement(session, 'Major_Well').state.players[0]!
  expect(p.improvements).toContain('Major_Well')
  expect(p.resources.wood).toBe(0)
})

it('retains which of the two free prices saved wood or clay', () => {
  const saved = [0, 1].map(index => {
    const session = mixedSession(6, (s, p) => {
      p.occupationPlayed = [id]
      p.minorHand = ['G043_FoodStorehouse']
      for (const other of s.players.slice(1)) other.minorPlayed = ['G071_DualField']
    }, 5)
    const r = playMinor(session, 'G043_FoodStorehouse')
    expect(flOptions(r)).toHaveLength(2)
    const paid = session.resolveChoice(0, flOptions(r)[index]!.value)
    ok(paid)
    const p = paid.state.players[0]!
    expect(p.minorPlayed).toContain('G043_FoodStorehouse')
    expect(p.resources).toMatchObject({ wood: 0, clay: 0 })
    const stats = readCardResourceStats(p, id)
    return [stats?.saved.wood ?? 0, stats?.saved.clay ?? 0]
  })
  expect(saved).toEqual(expect.arrayContaining([[3, 0], [0, 3]]))
})

it.each([true, false])('includes Potter when it belongs to the owner %s', owner => {
  const target = 'A051_DriftNetBoat'
  const session = mixedSession(6, (s, p) => {
    p.occupationPlayed = [id]
    s.players[owner ? 0 : 1]!.occupationPlayed.push('H140_Potter')
    if (owner) s.players[1]!.minorPlayed = ['G071_DualField']
    s.players[2]!.minorPlayed = ['A041_VegetableSlicer']
    p.minorHand = [target]
    p.resources.reed = 1
    s.availableMajorImprovements = []
  }, 4)
  const r = session.takeAction(0, 'major-improvement')
  expect(r.ok).toBe(!owner)
  expect(r.state.players[0]!.minorPlayed.includes(target)).toBe(!owner)
  expect(r.state.players[0]!.resources.reed).toBe(Number(owner))
})
