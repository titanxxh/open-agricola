import assert from 'node:assert/strict'
import { afterEach, it, describe, expect } from 'vitest'
import type { SessionResponse } from '../game/authoritative-session'
import { assertRejectedUnchanged } from './_helpers/negative-rule-audit'
import * as audit47Cards from './_helpers/audit/ae-negative-47-cards'
import { familySize } from '../../shared/domain/player'
import { serializeSessionSnapshot } from '../../shared/session/serialization'

describe('ae-negative-47-cards', () => {
  const { sessions, save, make, finish, lesson, sell } = audit47Cards
  afterEach(() => sessions.splice(0).forEach(s => s.dispose()))
  it('E106 N1 actual Lessons sells each building resource for exact wood clay two or reed stone three food', () => { for (const [resource, food] of [['wood', 2], ['clay', 2], ['reed', 3], ['stone', 3]] as const) { const s = make('E106_EmergencySeller', st => { st.players[0]!.resources[resource] = 1 }, false), r = sell(s, lesson(s, 'E106_EmergencySeller'), [resource]); assert.equal(r.state.players[0]!.resources[resource], 0); assert.equal(r.state.players[0]!.resources.food, 100 + food); save(`E106-N1-${resource}`, r) } })
  it('E106 N2 two-person sale stops after two resources and decline preserves all resources', () => { const s = make('E106_EmergencySeller', st => Object.assign(st.players[0]!.resources, { wood: 1, clay: 1, reed: 1 }), false), p = lesson(s, 'E106_EmergencySeller'), rejected = assertRejectedUnchanged(s, () => s.resolveChoice(0, 'sell-food')), r = sell(s, p, ['wood', 'clay']); assert.equal(r.state.players[0]!.resources.wood, 0); assert.equal(r.state.players[0]!.resources.clay, 0); assert.equal(r.state.players[0]!.resources.reed, 1); assert.equal(r.state.players[0]!.resources.food, 104); const c = make('E106_EmergencySeller', st => Object.assign(st.players[0]!.resources, { wood: 1, stone: 1 }), false), cr = finish(c, lesson(c, 'E106_EmergencySeller'), false); assert.equal(cr.state.players[0]!.resources.wood, 1); assert.equal(cr.state.players[0]!.resources.stone, 1); assert.equal(cr.state.players[0]!.resources.food, 100); save('E106-N2', { p, rejected, r, cr }) })
  const sellerPrompts = (response: SessionResponse) => response.interaction.stateId === 'wait'
    && response.interaction.sourceCard === 'E106_EmergencySeller'
  const woodSale = (response: SessionResponse) => response.interaction.stateId === 'wait'
    ? response.interaction.request.options?.find(o => o.effectPreview && 'resourcesPaid' in o.effectPreview && o.effectPreview.resourcesPaid?.wood === 1)
    : undefined
  it('E106 S1 with one wood the first sale is asked once and sells on the first accept', () => {
    const s = make('E106_EmergencySeller', st => { st.players[0]!.resources.wood = 1 }, false)
    const first = lesson(s, 'E106_EmergencySeller')
    expect(sellerPrompts(first)).toBe(true)
    const sale = woodSale(first)
    expect(sale, JSON.stringify(first.interaction)).toBeDefined()
    expect(first.interaction.stateId === 'wait' && first.interaction.request.options?.some(o => o.value === '__skip__')).toBe(true)
    const sold = s.resolveChoice(0, sale!.value)
    expect(sold.ok, sold.error).toBe(true)
    expect(sold.state.players[0]!.resources).toMatchObject({ wood: 0, food: 102 })
    expect(woodSale(sold)).toBeUndefined()
  })
  it('E106 S2 declining the first sale ends the card without asking again', () => {
    const s = make('E106_EmergencySeller', st => { st.players[0]!.resources.wood = 2 }, false)
    const first = lesson(s, 'E106_EmergencySeller')
    expect(woodSale(first)).toBeDefined()
    const declined = s.resolveChoice(0, '__skip__')
    expect(declined.ok, declined.error).toBe(true)
    expect(sellerPrompts(declined), JSON.stringify(declined.interaction)).toBe(false)
    expect(declined.state.players[0]!.resources).toMatchObject({ wood: 2, food: 100 })
  })
  it('E106 S3 after a sale the next sale is asked once and declining it keeps the rest', () => {
    const s = make('E106_EmergencySeller', st => { st.players[0]!.resources.wood = 2 }, false)
    const sold = s.resolveChoice(0, woodSale(lesson(s, 'E106_EmergencySeller'))!.value)
    expect(sold.ok, sold.error).toBe(true)
    expect(sold.state.players[0]!.resources).toMatchObject({ wood: 1, food: 102 })
    expect(woodSale(sold), JSON.stringify(sold.interaction)).toBeDefined()
    const declined = s.resolveChoice(0, '__skip__')
    expect(declined.ok, declined.error).toBe(true)
    expect(sellerPrompts(declined)).toBe(false)
    expect(declined.state.players[0]!.resources).toMatchObject({ wood: 1, food: 102 })
  })
  it('E106 S4 the stored flow does not grow with the number of people', () => {
    const snapshotAtFirstPrompt = (people: number) => {
      const s = make('E106_EmergencySeller', st => {
        const p = st.players[0]!
        Object.assign(p.resources, { wood: 5, clay: 5, reed: 5, stone: 5 })
        p.workers.slice(0, people).forEach(worker => { worker.isActive = true })
        p.rooms = people
        p.roomTiles.push(...[{ row: 0, col: 0 }, { row: 0, col: 1 }, { row: 1, col: 1 }].slice(0, people - 2))
      }, false)
      const first = lesson(s, 'E106_EmergencySeller')
      expect(woodSale(first)).toBeDefined()
      expect(familySize(s.state.players[0]!)).toBe(people)
      return JSON.stringify(serializeSessionSnapshot(s.state, s)).length
    }
    expect(snapshotAtFirstPrompt(5) - snapshotAtFirstPrompt(2)).toBeLessThanOrEqual(20 * 1024)
  })
  it('E106 N3 without building resources playing the card asks nothing', () => {
    const s = make('E106_EmergencySeller', () => {}, false)
    const played = lesson(s, 'E106_EmergencySeller')
    expect(sellerPrompts(played), JSON.stringify(played.interaction)).toBe(false)
    expect(played.state.players[0]!.resources.food).toBe(100)
  })
})
