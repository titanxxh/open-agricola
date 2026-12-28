import { GameSession } from '../game/authoritative-session'
import { createWorkSession, revealRoundSpaces } from './_helpers/session-fixtures'
import { setWorkersAtHome } from '../../shared/domain/player'
import { getAssignedAnimalsByType } from '../../shared/domain/animals'
import { countRoomAnimals } from '../../shared/domain/animals'
import assert from 'node:assert/strict'
import { afterEach, it, describe } from 'vitest'
import { assertRejectedUnchanged, assertUndoRestored, undoRuleSnapshot } from './_helpers/negative-rule-audit'
import * as audit07Scoring from './_helpers/audit/ae-negative-07-scoring'

describe('ae-negative-07-scoring', () => {
  const { WOOL, sessions, ok, options, buy, denied, bonus, renovate, housing, wool } = audit07Scoring
  afterEach(() => sessions.splice(0).forEach(s => s.dispose()))
  it('A038 N1 four sheep reject forged purchase and five legally housed sheep buy for free once', () => { denied(wool({ sheep: 4 }), WOOL); const s = wool(); const r = buy(s, WOOL); assert.equal(r.state.players[0]!.resources.sheep, 5); assert.equal(r.state.players[0]!.resources.food, 20); assert.equal(bonus(r, WOOL), 3); assertRejectedUnchanged(s, () => s.resolveChoice(0, WOOL)) })
  it('A038 N2 pasture house and loose stable sheep jointly meet the exact five threshold', () => { const s = wool({ mixed: true }); const r = buy(s, WOOL); assert.equal(r.state.players[0]!.pastures[0]!.animalCount, 3); assert.equal(countRoomAnimals(r.state.players[0]!), 1); assert.equal(Object.values(r.state.players[0]!.stableAnimals ?? {}).filter(x => x.animalType === 'sheep').length, 1); assert.equal(bonus(r, WOOL), 3) })
  it('A038 N3 opponent sheep and controlled unallocated supply cannot satisfy owner board prerequisite', () => {
    denied(wool({ sheep: 0 }, state => housing(state, 5, 1)), WOOL)
    denied(wool({ sheep: 0 }, state => { state.players[0]!.resources.sheep = 5 }), WOOL)
  })
  it('A038 N4 literal wooden clay stone bonuses are stable under repeated score reads', () => { for (const [house, expected] of [['wood', 3], ['clay', 2], ['stone', 0]] as const) { const s = wool({ played: true }, state => { state.players[0]!.houseType = house }); assert.equal(bonus(s.getState(), WOOL), expected); assert.equal(bonus(s.getState(), WOOL), expected) } })
  it('A038 N5 card in hand and only opponent played card grant no owner bonus', () => { assert.equal(bonus(wool().getState(), WOOL), 0); const s = wool({}, state => { state.players[0]!.minorHand = ['__test_placeholder__']; state.players[1]!.minorPlayed = [WOOL]; housing(state, 5, 1) }); assert.equal(bonus(s.getState(), WOOL), 0); assert.equal(bonus(s.getState(), WOOL, 1), 3) })
  it('A038 N6 actual cooking removes sheep without revoking card then actual renovation reduces bonus', () => {
    const s = wool({ played: true }, state => { state.players[0]!.improvements = ['Major_Fireplace1']; Object.assign(state.players[0]!.resources, { clay: 2, reed: 1 }) }); const menu = ok(s.takeAnytimeAction(0, 'exchange')); const c = options(menu).find(o => o.effectPreview?.kind === 'resourceExchange' && o.effectPreview.resourcesPaid?.sheep === 5); assert(c, JSON.stringify(menu.interaction)); assert(c.value.startsWith('trade:'))
    const cooked = ok(s.resolveChoice(0, `bulk:${c.value.split(':')[1]}=5`)); assert.equal(cooked.state.players[0]!.resources.sheep, 0); assert.equal(cooked.state.players[0]!.resources.food, 30); assert.equal(bonus(cooked, WOOL), 3)
    const r = renovate(s); assert.equal(r.state.players[0]!.houseType, 'clay'); assert.equal(bonus(r, WOOL), 2)
  })
  it('A038 N7 actual free purchase and renovation each support whole action undo and retry', () => {
    const s = wool(); const before = undoRuleSnapshot(s.getState()); assert.equal(bonus(buy(s, WOOL), WOOL), 3); assertUndoRestored(before, s.undoAction()); assert.equal(bonus(buy(s, WOOL), WOOL), 3)
    const reno = wool({ played: true }, state => Object.assign(state.players[0]!.resources, { clay: 2, reed: 1 })); const snapshot = undoRuleSnapshot(reno.getState()); assert.equal(bonus(renovate(reno), WOOL), 2); assertUndoRestored(snapshot, reno.undoAction()); assert.equal(bonus(renovate(reno), WOOL), 2)
  })
})

describe('A038_WoolBlankets counts sheep held on cards', () => {
  const sessions: GameSession[] = []
  afterEach(() => sessions.splice(0).forEach(s => s.dispose()))
  const setup = (fifthSheepZone: { id: string; zoneType: string }) => {
    const s = createWorkSession({ seed: 9107, options: { playerCount: 4 }, configure: state => {
      state.round = 7
      state.currentPlayerIndex = 0
      revealRoundSpaces(state, 'sheep-market')
      state.players.forEach((p, i) => {
        setWorkersAtHome(state, p, i === 0 ? 2 : 0)
        p.minorHand = ['__test_placeholder__']; p.occupationHand = ['__test_placeholder__']; p.minorPlayed = []; p.occupationPlayed = []; p.improvements = []
        p.cardStates = {}; p.fields = []; p.pastures = []; p.fenceSegments = []; p.stableTiles = []; p.stableAnimals = {}; p.houseAnimals = {}
        Object.assign(p.resources, { wood: 0, clay: 0, reed: 0, stone: 0, food: 10, grain: 0, vegetable: 0, sheep: 0, boar: 0, cattle: 0 })
      })
      const p = state.players[0]!
      p.minorHand = ['A038_WoolBlankets']; p.occupationPlayed = ['B148_PetBroker']
      p.pastures = [{ id: 'p1', size: 2, tiles: [{ row: 0, col: 3 }, { row: 0, col: 4 }], stables: 0, animalType: 'sheep', animalCount: 4 } as never]
      p.fenceSegments = ['H-0-3', 'H-0-4', 'H-1-3', 'H-1-4', 'V-0-3', 'V-0-5'].map(edge => ({ edge, type: 'fence', source: { kind: 'own', ownerPlayerId: p.id } })) as never
      p.resources.sheep = 4
      state.actionSpaces.find(a => a.id === 'sheep-market')!.resources.sheep = 1
    } })
    sessions.push(s)
    const market = s.takeAction(0, 'sheep-market')
    assert.equal(market.interaction.stateId === 'wait' && market.interaction.request.kind, 'animal-reorg')
    const placed = s.resolveChoice(0, 'confirm', [
      { id: 'p1', zoneType: 'pasture', animalType: 'sheep', animalCount: 4, animalCounts: { sheep: 4 } },
      { ...fifthSheepZone, animalType: 'sheep', animalCount: 1, animalCounts: { sheep: 1 } },
    ] as unknown as Record<string, unknown>)
    assert.ok(placed.ok, placed.ok ? '' : placed.error)
    if (placed.interaction.stateId === 'wait' && placed.interaction.request.kind === 'confirm-next-player') s.resolveChoice(0, 'confirm')
    return s
  }
  const buyAtMeetingPlace = (s: GameSession) => {
    let r = s.takeAction(0, 'meeting-place')
    for (let i = 0; i < 4 && r.ok && r.interaction.stateId === 'wait' && r.interaction.request.kind === 'choice'; i++) {
      const options = (r.interaction.request as { options: Array<{ value: string }> }).options
      if (options.some(o => o.value === WOOL)) return s.resolveChoice(0, WOOL)
      const minor = options.find(o => o.value.includes('improvement'))
      if (!minor) break
      r = s.resolveChoice(0, minor.value)
    }
    return r
  }
  const WOOL = 'A038_WoolBlankets'

  it('a fifth sheep on B148_PetBroker meets the five sheep prerequisite', () => {
    const s = setup({ id: 'card:B148_PetBroker', zoneType: 'card' })
    assert.equal(s.withCtx(() => getAssignedAnimalsByType(s.state.players[0]!, s.state)).sheep, 5)
    const r = buyAtMeetingPlace(s)
    assert.ok(r.ok, r.ok ? '' : r.error)
    assert.ok(r.state.players[0]!.minorPlayed.includes(WOOL))
  })

  it('four sheep on the farm and none on a card stay below the prerequisite', () => {
    const s = setup({ id: 'card:B148_PetBroker', zoneType: 'card' })
    const state = s.getState().state
    state.players[0]!.cardStates = {}
    state.players[0]!.resources.sheep = 4
    s.loadState(state)
    assert.equal(s.withCtx(() => getAssignedAnimalsByType(s.state.players[0]!, s.state)).sheep, 4)
    const r = buyAtMeetingPlace(s)
    assert.ok(!r.state.players[0]!.minorPlayed.includes(WOOL))
  })
})
