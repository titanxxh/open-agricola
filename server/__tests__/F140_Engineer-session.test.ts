import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { playImprovement } from './_helpers/card-play-lifecycle'
import { loadTestCardImpls } from './_helpers/session-fixtures'
import { resolveNonSkipChoice } from './_helpers/trigger-select'
import { goodsOf, ok } from './_helpers/single-card-session'

const id = 'F140_Engineer'

it.each(['free', 'alternative', 'short', 'ordinary', 'empty'])('printed stone %s', mode => {
  const target = mode === 'alternative' ? 'B065_GrainDepot' : mode === 'ordinary' ? 'G071_DualField' : 'D044_ForestWell'
  const session = mixedSession(7, (s, p) => {
    p.occupationPlayed = [id, 'A098_StableArchitect']
    p.minorHand = mode === 'empty' ? ['__test_placeholder__'] : [target]
    s.availableMajorImprovements = []
    Object.assign(p.resources, { wood: mode === 'alternative' ? 2 : 0, stone: Number(mode === 'short'), food: 0 })
    if (mode === 'free') p.occupationPlayed.push('gift')
  })
  loadTestCardImpls(session, { gift: { listeners: [{
    id: 'gift', cardIds: ['gift'], actionSpaces: ['grain-seeds'], phases: ['after'],
    handler: () => ({ sourceCard: 'gift', flow: {
      type: 'leaf', actionId: 'improvement', sourceCard: 'gift', params: { exactCost: {}, types: ['minor'] },
    } }),
  }] } })
  if (mode === 'empty') {
    const r = session.takeAction(0, 'major-improvement')
    expect(r.ok).toBe(false)
    expect(goodsOf(r).food).toBe(0)
    return
  }
  const r = mode === 'free' ? session.takeAction(0, 'grain-seeds') : playImprovement(session, target)
  expect(r.state.players[0]!.minorPlayed).toContain(target)
  expect(goodsOf(r).food).toBe(mode === 'short' || mode === 'ordinary' ? 1 : 2)
})

it.each([true, false])('retains Stone Company payment requirements with a stone cost of %s', stone => {
  const target = stone ? 'E047_SyrupTap' : 'A051_DriftNetBoat'
  const session = mixedSession(14, (s, p) => {
    p.occupationPlayed = [id]
    p.minorPlayed = ['A023_StoneCompany']
    p.minorHand = [target]
    Object.assign(p.resources, { food: 0, wood: 1, reed: 1 })
    s.availableMajorImprovements = []
    s.actionSpaces.find(a => a.id === 'western-quarry')!.resources.stone = 1
  })
  let r = ok(session.takeAction(0, 'western-quarry'))
  if (stone) {
    for (let i = 0; i < 4 && r.interaction.request.kind !== 'confirm-next-player'; i++) {
      r = ok(resolveNonSkipChoice(session, r))
    }
  }
  expect(r.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
  expect(r.state.players[0]!.minorPlayed.includes(target)).toBe(stone)
  expect(goodsOf(r)).toMatchObject({ food: stone ? 2 : 0, wood: Number(!stone), reed: 1, stone: Number(!stone) })
})

it.each([true, false])('funds a two-food Forest Well payment only with Contractor %s', contractor => {
  const target = 'D044_ForestWell'
  const session = mixedSession(7, (s, p) => {
    p.occupationPlayed = [id, contractor ? 'CWM011_Contractor' : 'A098_StableArchitect']
    p.minorHand = [target]
    Object.assign(p.resources, { food: 0, stone: 0 })
    s.availableMajorImprovements = []
  })
  let result = session.takeAction(0, 'major-improvement')
  expect(result.ok).toBe(contractor)
  if (contractor) {
    for (let i = 0; i < 4 && result.interaction.request.kind !== 'confirm-next-player'; i++) {
      result = ok(resolveNonSkipChoice(session, result))
    }
    expect(result.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
  }
  expect(result.state.players[0]!.minorPlayed.includes(target)).toBe(contractor)
  expect(goodsOf(result)).toMatchObject({ food: 0, stone: 0 })
})

it.each([true, false])('keeps both purchase paths when choosing the stone card %s', stone => {
  const session = mixedSession(7, (s, p) => {
    p.occupationPlayed = [id, 'CWM011_Contractor']
    p.minorHand = ['D044_ForestWell', 'G071_DualField']
    p.resources.food = 0
    s.availableMajorImprovements = []
  })
  const menu = ok(session.takeAction(0, 'major-improvement'))
  expect(goodsOf(menu).food).toBe(0)
  const options = menu.interaction.request.options!
  expect(options).toHaveLength(2)
  const choice = options.find(o => stone ? o.sourceCard === id : o.labelKey === 'ui.interactionDoNotReplace')!
  const r = ok(session.resolveChoice(0, choice.value))
  expect(r.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
  expect(r.state.players[0]!.minorPlayed).toEqual([stone ? 'D044_ForestWell' : 'G071_DualField'])
  expect(goodsOf(r)).toMatchObject({ food: Number(!stone), stone: 0 })
})
