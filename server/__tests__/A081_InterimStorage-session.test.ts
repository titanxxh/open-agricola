import type { GameSession as QuarrySession, SessionResponse as QuarryResponse } from '../game/authoritative-session'
import { createWorkSession as createQuarrySession, revealRoundSpaces as revealQuarry } from './_helpers/session-fixtures'
import { setWorkersAtHome as setQuarryWorkersAtHome } from '../../shared/domain/player'
import assert from 'node:assert/strict'
import fs from './_helpers/audit-evidence-fs'
import { afterAll, afterEach, it, describe } from 'vitest'
import type { Resource } from '../../shared/contract/types'
import { assertUndoRestored, confirmNext, undoRuleSnapshot } from './_helpers/negative-rule-audit'
import * as audit11SourceStorage from './_helpers/audit/ae-negative-11-source-storage'

describe('ae-negative-11-source-storage', () => {
  const { STORE, CERT, root, sessions, saved, save, setup, buy, deny, turn, end, flow, storage, supply, stock, store, certificate } = audit11SourceStorage
  afterAll(() => { fs.mkdirSync(root, { recursive: true }); fs.writeFileSync(`${root}/manifest.json`, JSON.stringify({ raw: process.env.AGRICOLA_NEGATIVE_RAW === '1', files: saved }, null, 2)) })
  afterEach(() => sessions.splice(0).forEach(s => s.dispose()))
  it('A081 N1 actual two food purchase rejects one food without storing goods', () => { deny(setup(STORE, { played: false, resources: { food: 1 } }), STORE); const r = buy(setup(STORE, { played: false, resources: { food: 2 } }), STORE); assert.equal(r.state.players[0]!.resources.food, 0); assert.ok(r.state.players[0]!.minorPlayed.includes(STORE)); assert.deepEqual(storage(r), { wood: 0, clay: 0, reed: 0 }) })
  it('A081 N2 actual clay reed and both stone spaces store one offset good per use', () => { for (const [space, resource, stored] of [['clay-pit', 'clay', 'wood'], ['reed-bank', 'reed', 'clay'], ['eastern-quarry', 'stone', 'reed'], ['western-quarry', 'stone', 'reed']] satisfies Array<[string, keyof Resource, 'wood' | 'clay' | 'reed']>) for (const amount of [2, 5]) { const s = store(14, state => stock(state, space, resource, amount)); const r = turn(s, 0, space); assert.equal(r.state.players[0]!.resources[resource], amount); assert.equal(storage(r)[stored], 1); assert.equal(r.state.players[0]!.resources[stored], 0); save(`A081-N2-${space}-${amount}`, r) } })
  it('A081 N3 opponent wood space unplayed and card gain do not store owner goods', () => {
   const s = store(); turn(s, 0, 'forest'); assert.deepEqual(storage(s.getState()), { wood: 0, clay: 0, reed: 0 }); turn(s, 1, 'clay-pit'); assert.deepEqual(storage(s.getState()), { wood: 0, clay: 0, reed: 0 }); const u = setup(STORE, { played: false }); turn(u, 0, 'clay-pit'); assert.deepEqual(storage(u.getState()), { wood: 0, clay: 0, reed: 0 })
   const g = setup('A016_RammedClay', { played: false }, state => state.players[0]!.minorPlayed = [STORE]); const r = buy(g, 'A016_RammedClay'); assert.equal(r.state.players[0]!.resources.clay, 1); assert.deepEqual(storage(r), { wood: 0, clay: 0, reed: 0 })
  })
  it('A081 N4 clay and reed earned through real rounds five and six all pay at natural round seven entry', () => {
   const s = store(5, state => { stock(state, 'clay-pit', 'clay', 2); stock(state, 'reed-bank', 'reed', 2) }); turn(s, 0, 'clay-pit'); turn(s, 1, 'forest'); turn(s, 0, 'reed-bank'); let r = confirmNext(s, turn(s, 1, 'grain-seeds')); assert.equal(r.state.round, 6); assert.deepEqual(storage(r), { wood: 1, clay: 1, reed: 0 }); save('A081-N4-round-six-visible-sources', r); assert.equal(r.state.roundActionOrder.indexOf('western-quarry') + 1, 7); assert.equal(r.state.actionSpaces.find(a => a.id === 'western-quarry')!.resources.stone, 0); turn(s, 0, 'clay-pit'); turn(s, 1, 'forest'); turn(s, 0, 'reed-bank'); r = confirmNext(s, turn(s, 1, 'grain-seeds')); assert.equal(r.state.round, 7); assert.deepEqual(storage(r), { wood: 0, clay: 0, reed: 0 }); assert.deepEqual(supply(r), { wood: 2, clay: 5, reed: 3, stone: 0 }); save('A081-N4-natural-payout', r)
  })
  it('A081 N5 natural eleven and fourteen entry pay all while nine and later round seven storage do not', () => {
   for (const round of [10, 13, 8]) { const s = store(round, state => state.players[0]!.cardStates[STORE] = { counters: { wood: 2, clay: 1, reed: 3 } }); const r = end(s); const due = round !== 8; assert.equal(r.state.round, round + 1); assert.deepEqual(storage(r), due ? { wood: 0, clay: 0, reed: 0 } : { wood: 2, clay: 1, reed: 3 }); assert.deepEqual(supply(r), due ? { wood: 2, clay: 1, reed: 3, stone: 0 } : { wood: 0, clay: 0, reed: 0, stone: 0 }); save(`A081-N5-${round}`, r) }
   const s = store(6); end(s); const r = turn(s, 0, 'clay-pit'); assert.equal(r.state.round, 7); assert.deepEqual(storage(r), { wood: 1, clay: 0, reed: 0 }); assert.equal(r.state.players[0]!.resources.wood, 0)
  })
  it('A081 N6 receiving one clay through Work Certificate does not use the clay accumulation space', () => { const s = certificate({ forest: 0 }, state => { state.players[0]!.minorPlayed.push(STORE); stock(state, 'clay-pit', 'clay', 4) }); const r = flow(s, turn(s, 0, 'grain-seeds'), CERT); assert.equal(r.state.players[0]!.resources.clay, 1); assert.equal(r.state.actionSpaces.find(a => a.id === 'clay-pit')!.resources.clay, 3); assert.equal(r.state.actionSpaces.find(a => a.id === 'clay-pit')!.takenBy.length, 0); save('A081-N6-partial-receipt', r); assert.deepEqual(storage(r), { wood: 0, clay: 0, reed: 0 }) })
  it('A081 N7 actual storage use undo restores pile worker goods logs and score before one retry', () => { const s = store(6, state => stock(state, 'clay-pit', 'clay', 2)), before = undoRuleSnapshot(s.getState()); turn(s, 0, 'clay-pit'); const undone = s.undoAction(); save('A081-N7-undo', { before: JSON.parse(before), undone }); assertUndoRestored(before, undone); const r = turn(s, 0, 'clay-pit'); assert.deepEqual(storage(r), { wood: 1, clay: 0, reed: 0 }); assert.equal(r.state.players[0]!.resources.clay, 2); save('A081-N7-retry', r) })
})

describe('A081_InterimStorage reads the accumulating type of the space', () => {
  const CARD = 'A081_InterimStorage'
  const sessions: QuarrySession[] = []
  afterEach(() => sessions.splice(0).forEach(s => s.dispose()))
  const quarrySession = (clay: number) => {
    const s = createQuarrySession({ seed: 9411, options: { playerCount: 2 }, configure: state => {
      state.round = 11
      state.currentPlayerIndex = 0
      for (const p of state.players) {
        setQuarryWorkersAtHome(state, p, 2)
        Object.assign(p, { minorHand: ['__test_placeholder__'], occupationHand: ['__test_placeholder__'], minorPlayed: [], occupationPlayed: [], improvements: [], cardStates: {} })
        Object.assign(p.resources, { wood: 0, clay: 0, reed: 0, stone: 0, food: 10 })
      }
      const owner = state.players[0]!
      owner.minorPlayed = [CARD]
      revealQuarry(state, 'eastern-quarry')
      Object.assign(state.actionSpaces.find(a => a.id === 'eastern-quarry')!.resources, { stone: 1, clay })
    } })
    sessions.push(s)
    return s
  }
  const useQuarry = (clay: number) => {
    const s = quarrySession(clay)
    let r: QuarryResponse = s.takeAction(0, 'eastern-quarry')
    for (let i = 0; i < 4 && r.ok && r.interaction.stateId === 'wait' && r.interaction.request.kind === 'choice'; i++) {
      const options = r.interaction.request.options
      const pick = options.find(o => o.value.startsWith('occ:')) ?? options.find(o => !o.value.startsWith('__'))
      if (!pick) break
      r = s.resolveChoice(0, pick.value)
    }
    assert.ok(r.ok, r.ok ? '' : r.error)
    return r
  }

  it('a Quarry that also holds clay put back by another card still stores 1 reed', () => {
    const r = useQuarry(2)
    assert.deepEqual(r.state.players[0]!.cardStates[CARD]!.counters, { reed: 1 })
  })

  it('a Quarry holding only stone stores 1 reed', () => {
    const r = useQuarry(0)
    assert.deepEqual(r.state.players[0]!.cardStates[CARD]!.counters, { reed: 1 })
  })

  it('the Day Laborer stores nothing', () => {
    const s = quarrySession(0)
    const r = s.takeAction(0, 'day-laborer')
    assert.ok(r.ok)
    assert.equal(r.state.players[0]!.cardStates[CARD]?.counters, undefined)
  })
})
