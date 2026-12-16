import { describe, expect, it, onTestFinished } from 'vitest'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { mixedSession } from './_helpers/classic-mixed-session'
import { bonusScore } from './_helpers/card-play-lifecycle'
import { playMinor, sessionOptions } from './_helpers/card-regression-session'
import { confirmTurns } from './_helpers/classic-fl'
import { setupMoorAudit } from './_helpers/moor-rules-audit'
import { resolveNonSkipChoice } from './_helpers/trigger-select'

const hash = 'CFL028_HashwithFries'
const tanner = 'E085_MasterTanner'
const hall = 'CWM079_FestivalHall'
const ingredients = { grain: 1, vegetable: 1, cattle: 1 }

describe('Hash with Fries', () => {
  it.each([true, false])('passes to the left, resolving slaughter effects only on exchange, accept=%s', accept => {
    const session = mixedSession(5, (_state, player, opponent) => {
      player.minorHand = [hash]
      player.occupationPlayed = [tanner]
      opponent.minorPlayed = ['CI097_Slaughterhouse']
      Object.assign(player.resources, ingredients)
      player.houseAnimals = { '2-0': 'cattle' }
    })
    const offer = playMinor(session, hash)
    expect(sessionOptions(offer).some(o => o.sourceCard === hash)).toBe(true)
    let r = accept ? resolveNonSkipChoice(session, offer) : session.resolveChoice(0, '__skip__')
    if (accept) {
      expect(sessionOptions(r).some(o => o.sourceCard === tanner)).toBe(true)
      r = resolveNonSkipChoice(session, r)
    }
    r = confirmTurns(session, r)
    const [owner, next] = r.state.players
    expect(next!.minorHand).toContain(hash)
    expect(next!.resources.food).toBe(accept ? 11 : 10)
    expect(owner!.resources).toMatchObject(accept ? { grain: 0, vegetable: 0, cattle: 0, food: 14 } : { ...ingredients, food: 10 })
    expect(owner!.cardStates[tanner]?.stack ?? []).toEqual(accept ? ['food'] : [])
    expect(bonusScore(r, hash)).toBe(accept ? 3 : 0)
    const receipts = r.state.events.filter(e => e.type === 'resource.exchanged' && e.sourceCardId === hash)
    expect(receipts).toHaveLength(accept ? 1 : 0)
    if (accept) expect(receipts[0]).toMatchObject({ paid: ingredients, gained: { food: 5 } })
  })

  it('requires all three goods even if the player intends to skip the exchange', () => {
    const session = mixedSession(5, (_state, player) => {
      player.minorHand = [hash]
      Object.assign(player.resources, { grain: 1, vegetable: 1 })
    })
    expect(playMinor(session, hash).state.players[0]!.minorHand).toContain(hash)
  })

  it('triggers Leather Saddle and Oak Bark once with three horses in play', () => {
    const session = setupMoorAudit(2, 5)
    onTestFinished(() => session.dispose())
    const player = session.state.players[0]!
    player.minorHand = [hash]
    player.minorPlayed = ['M069_LeatherSaddle', 'M115_OakBark']
    player.improvements = ['Major_Joinery', 'Major_Pottery']
    player.pastures = [{
      id: 'pasture-1', tiles: [{ row: 0, col: 1 }, { row: 0, col: 2 }], animalType: 'horse', animalCount: 3,
    }]
    player.fenceSegments = ['H-0-1', 'H-0-2', 'H-1-1', 'H-1-2', 'V-0-1', 'V-0-3'].map(edge => ({
      edge, type: 'fence', source: { kind: 'own', ownerPlayerId: player.id },
    }))
    Object.assign(player.resources, { ...ingredients, wood: 0, horse: 3 })
    player.houseAnimals = { '2-0': 'cattle' }
    session.loadState(session.state)
    const done = resolveNonSkipChoice(session, playMinor(session, hash))
    expect(done.ok, done.error).toBe(true)
    expect(done.state.players[0]!.resources).toMatchObject({ wood: 1, horse: 3, cattle: 0 })
    expect(done.state.players[0]!.cardStates.M069_LeatherSaddle?.counters?.bonusVp).toBe(1)
  })
})

describe('Festival Hall', () => {
  it('does not offer a conversion without grain', () => {
    const session = mixedSession(4, (state, player) => {
      player.minorPlayed = [hall]
      for (const p of state.players) markAllWorkersUsed(state, p)
    })
    const result = session.performRoundEnd()
    expect(result.ok, result.error).toBe(true)
    expect(sessionOptions(result).some(o => o.sourceCard === hall)).toBe(false)
    expect(result.state.events.some(e => e.type === 'resource.exchanged' && e.sourceCardId === hall)).toBe(false)
  })


  it.each(['wood', 'clay', 'reed', 'stone', 'skip'] as const)('records one conversion when choosing %s', material => {
    const session = mixedSession(4, (state, player) => {
      player.minorPlayed = [hall]
      player.fields = [2, 3].map(col => ({ row: 0, col, stacks: [{ kind: 'grain', remaining: 2 }] }))
      for (const p of state.players) markAllWorkersUsed(state, p)
    })
    const offer = session.performRoundEnd()
    const options = sessionOptions(offer)
    const option = options.find(o => material === 'skip' ? o.value === '__skip__'
      : o.effectPreview?.kind === 'resourceExchange' && o.effectPreview.resourcesGained?.[material] === 1)
    expect(option, JSON.stringify(options)).toBeDefined()
    const r = session.resolveChoice(0, option!.value)
    expect(sessionOptions(offer).some(o => o.sourceCard === hall)).toBe(true)
    expect(r.ok, r.error).toBe(true)
    const player = r.state.players[0]!
    const receipts = r.state.events.filter(e => e.type === 'resource.exchanged' && e.sourceCardId === hall)
    if (material === 'skip') {
      expect(player.resources).toMatchObject({ food: 6, grain: 2 })
      expect(receipts).toHaveLength(0)
      return
    }
    expect(player.resources).toMatchObject({ food: 8, grain: 1, [material]: 1 })
    expect(player.stats?.resourcesConverted.grain).toBe(1)
    expect(player.stats?.foodFromConversion.grain).toBe(2)
    expect(receipts).toMatchObject([{ paid: { grain: 1 }, gained: { food: 2, [material]: 1 } }])
  })
})
