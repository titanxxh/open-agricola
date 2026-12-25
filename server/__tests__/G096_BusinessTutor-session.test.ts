import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { loadTestCardImpls } from './_helpers/session-fixtures'
import { resolveNonSkipChoice, resolveSkipChoice } from './_helpers/trigger-select'
import { ok, goodsOf } from './_helpers/single-card-session'
import { flOptions } from './_helpers/classic-fl'

const id = 'G096_BusinessTutor'

it.each(['two', 'one', 'no food', 'no job', 'clay', 'cannot buy'])('renovate and play %s', mode => {
  const clay = mode === 'clay' || mode === 'cannot buy'
  const session = mixedSession(9, (s, p) => {
    p.occupationPlayed = [id, 'fixture']
    s.availableMajorImprovements = ['Major_Fireplace1']
    p.houseType = clay ? 'wood' : 'clay'
    if (mode !== 'no job') p.occupationHand = ['A116_WoodCutter', 'F114_GardeningEnthusiast']
    p.minorHand = ['H053_LandingNet']
    Object.assign(p.resources, { food: mode === 'no food' ? 0 : 1, reed: mode === 'clay' ? 2 : 1, clay: mode === 'clay' ? 4 : 2, stone: 2 })
  })
  loadTestCardImpls(session, { fixture: { listeners: [{
    id: 'fixture', cardIds: ['fixture'], actionSpaces: ['grain-seeds'], phases: ['after'],
    handler: () => ({ flow: { type: 'leaf', actionId: 'renovate-house', sourceCard: 'fixture' } }),
  }] } })
  let r = ok(session.takeAction(0, 'grain-seeds'))
  expect(r.state.players[0]!.houseType).toBe(clay ? 'clay' : 'stone')
  const accept = ['one', 'two', 'clay'].includes(mode)
  if (accept) {
    r = ok(resolveNonSkipChoice(session, r))
    if (flOptions(r).some(o => o.value.includes('_') && o.value !== '__skip__')) r = ok(resolveNonSkipChoice(session, r))
    r = ok((mode === 'one' ? resolveSkipChoice : resolveNonSkipChoice)(session, r))
    if (flOptions(r).some(o => o.value.includes('Major_') || o.value.includes('H053_'))) r = ok(resolveNonSkipChoice(session, r))
  }
  const p = r.state.players[0]!
  expect(p.occupationPlayed).toHaveLength(mode === 'two' ? 4 : mode === 'one' ? 3 : 2)
  expect(goodsOf(r).food).toBe(clay || mode === 'no job' ? 1 : 0)
  if (mode === 'clay') {
    expect(goodsOf(r)).toMatchObject({ reed: 0, clay: 0 })
    expect(p.minorPlayed).toContain('H053_LandingNet')
    expect(p.improvements).toContain('Major_Fireplace1')
  }
  expect(r.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
})
