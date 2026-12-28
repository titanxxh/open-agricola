import assert from 'node:assert/strict'
import { afterEach, it, describe } from 'vitest'
import * as audit47Cards from './_helpers/audit/ae-negative-47-cards'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import { createWorkSession } from './_helpers/session-fixtures'
import { markAllWorkersUsed } from '../../shared/domain/player'

describe('ae-negative-47-cards', () => {
  const { sessions, save, ok, make, finish, end } = audit47Cards
  afterEach(() => sessions.splice(0).forEach(s => s.dispose()))
  it('D107 N1 returning home discards all one or three clay for exactly three food or one score bonus', () => { for (const [clay, vp] of [[1, false], [3, false], [3, true]] as const) { const s = make('D107_Bellfounder', st => { st.players[0]!.resources.clay = clay }, true, 8); let p = end(s); for (let n = 0; n < 12; n++) { const i = p.interaction; assert.ok(i.stateId === 'wait' && (i.request.kind === 'choice' || i.request.kind === 'select-trigger'), JSON.stringify(i)); const options = i.request.options; if (i.request.kind === 'choice' && options.filter(o => o.value !== '__skip__' && o.value !== '__pass__').length === 2) { const o = options.filter(o => o.value !== '__skip__' && o.value !== '__pass__')[vp ? 1 : 0]; assert.ok(o); p = ok(s.resolveChoice(0, o.value)); break } const o = options.find(o => o.sourceCard === 'D107_Bellfounder' && o.value !== '__skip__' && o.value !== '__pass__'); assert.ok(o); p = ok(s.resolveChoice(0, o.value)) } const r = finish(s, p, false); assert.equal(r.state.players[0]!.resources.clay, 0); assert.equal(r.state.players[0]!.resources.food, vp ? 100 : 103); assert.equal(r.state.players[0]!.cardStates.D107_Bellfounder?.counters?.bonusVp ?? 0, vp ? 1 : 0); if (vp) assert.equal(r.scores![0]!.categories.find(c => c.key === 'cardBonusVp')?.entries.find(e => e.type === 'bonus' && e.cardId === 'D107_Bellfounder')?.score, 1); save(`D107-N1-${clay}-${vp}`, r) } })
  it('D107 N2 declined or zero clay returning-home offer cannot grant food or points', () => { for (const clay of [0, 3]) { const s = make('D107_Bellfounder', st => { st.players[0]!.resources.clay = clay }, true, 8), p = end(s), r = finish(s, p, false); assert.equal(r.state.players[0]!.resources.clay, clay); assert.equal(r.state.players[0]!.resources.food, 100); assert.equal(r.state.players[0]!.cardStates.D107_Bellfounder?.counters?.bonusVp ?? 0, 0); save(`D107-N2-${clay}`, { p, r }) } })
})

describe('D107 Bellfounder discards its clay', () => {
  const { ok } = audit47Cards
  const sessions: GameSession[] = []
  afterEach(() => sessions.splice(0).forEach(s => s.dispose()))
  const returnHome = (minor?: string) => {
    const s = createWorkSession({ seed: 107, options: { playerCount: 2 }, configure: st => {
      st.round = 3
      st.players.forEach(p => { p.minorHand = ['__test_placeholder__']; p.occupationHand = ['__test_placeholder__']; p.resources.food = 30; markAllWorkersUsed(st, p) })
      const p = st.players[0]!
      p.occupationPlayed.push('D107_Bellfounder')
      p.resources.clay = 4
      if (minor) p.minorPlayed.push(minor)
    } })
    sessions.push(s)
    const start = s.state.events.length
    return { s, start, r: s.performRoundEnd() }
  }
  const offered = (r: SessionResponse) => r.interaction.stateId === 'wait'
    && (r.interaction.sourceCard === 'D107_Bellfounder' || (r.interaction.request.options ?? []).some(o => o.sourceCard === 'D107_Bellfounder' || o.value === 'D107_Bellfounder'))

  it('discards the clay without counting as a payment for Village School', () => {
    const { s, start, r: first } = returnHome('F082_VillageSchool')
    let r = first
    if (r.interaction.stateId === 'wait' && r.interaction.request.kind === 'select-trigger') r = ok(s.resolveChoice(0, 'D107_Bellfounder'))
    assert.ok(r.interaction.stateId === 'wait' && r.interaction.sourceCard === 'D107_Bellfounder', JSON.stringify(r.interaction))
    const food = r.interaction.request.options!.find(o => o.value !== '__skip__')!
    r = ok(s.resolveChoice(0, food.value))
    const events = r.state.events.slice(start)
    assert.ok(events.some(e => e.type === 'resource.moved' && e.reason === 'discard' && e.resources.clay === 4), JSON.stringify(events.filter(e => e.type === 'resource.moved')))
    assert.ok(!events.some(e => e.type === 'card.triggered' && e.sourceCardId === 'F082_VillageSchool'))
    assert.equal(r.state.players[0]!.resources.clay, 0)
    assert.equal(r.state.players[0]!.resources.food, 33)
  })

  it('is not offered when Brickyard forbids discarding clay', () => {
    const { r } = returnHome('F077_Brickyard')
    assert.ok(!offered(r), JSON.stringify(r.interaction))
    assert.equal(r.state.players[0]!.resources.clay, 4)
  })
})
