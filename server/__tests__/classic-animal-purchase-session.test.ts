import { describe, expect, it } from 'vitest'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { mixedSession } from './_helpers/classic-mixed-session'
import { sessionOptions } from './_helpers/card-regression-session'
import { resolveNonSkipChoice } from './_helpers/trigger-select'

const BUYER = 'CWM002_AnimalBuyer'
const HUNTER = 'CWM032_Hunter'
const SLAUGHTERHOUSE = 'CI097_Slaughterhouse'

const harvest = (food: number, hunter = false, seats = 2) => {
  const session = mixedSession(4, (state, owner, opponent) => {
    owner.resources.food = food
    owner.occupationPlayed = hunter ? [BUYER, HUNTER] : [BUYER]
    opponent.minorPlayed = [SLAUGHTERHOUSE]
    for (const player of state.players) markAllWorkersUsed(state, player)
  }, seats)
  const response = session.performRoundEnd()
  expect(response.ok, response.error).toBe(true)
  return { session, response }
}

describe('Animal Buyer single purchase after the field phase', () => {
  it('shows the three singles and six unordered pairs once each, for the full price', () => {
    const { response } = harvest(8)
    const choices = sessionOptions(response).flatMap(option => {
      const preview = option.effectPreview
      return preview?.kind === 'resourceExchange' ? [[preview.resourcesPaid?.food, preview.resourcesGained]] : []
    })
    expect(choices).toHaveLength(9)
    expect(choices).toEqual(expect.arrayContaining([
      [2, { sheep: 1 }], [3, { boar: 1 }], [4, { cattle: 1 }],
      [4, { sheep: 2 }], [5, { sheep: 1, boar: 1 }], [6, { sheep: 1, cattle: 1 }],
      [6, { boar: 2 }], [7, { boar: 1, cattle: 1 }], [8, { cattle: 2 }],
    ]))
  })

  it('pays once for both animals and asks for accommodation only after the purchase', () => {
    const { session, response } = harvest(5)
    const option = sessionOptions(response).find(o => o.effectPreview?.kind === 'resourceExchange'
      && o.effectPreview.resourcesGained?.sheep && o.effectPreview.resourcesGained.boar)
    expect(option).toBeDefined()
    const result = session.resolveChoice(0, option!.value)
    expect(result.interaction).toMatchObject({ request: { kind: 'animal-reorg' } })
    expect(result.state.players[0]!.resources).toMatchObject({ food: 0, sheep: 1, boar: 1 })
    if (result.interaction.stateId !== 'wait' || result.interaction.request.kind !== 'animal-reorg') {
      throw new Error('Missing accommodation choice')
    }
    const finished = session.resolveChoice(0, 'confirm', { zones: result.interaction.request.zones })
    expect(finished.ok, finished.error).toBe(true)
    expect(finished.state.events.filter(e => e.type === 'resource.exchanged' && e.exchangeSource === BUYER))
      .toEqual([expect.objectContaining({ paid: { food: 5 }, gained: { sheep: 1, boar: 1 } })])
  })

  it('lets Hunter exchange both purchased sheep before any excess is discarded', () => {
    const { session, response } = harvest(4, true, 4)
    const twoSheep = sessionOptions(response).find(option => option.effectPreview?.kind === 'resourceExchange'
      && option.effectPreview.resourcesGained?.sheep === 2)!
    expect(twoSheep).toBeDefined()
    const bought = session.resolveChoice(0, twoSheep.value)
    expect(bought.ok, bought.error).toBe(true)
    expect(bought.state.players[0]!.resources).toMatchObject({ food: 0, sheep: 2 })
    expect(sessionOptions(bought).some(option => option.sourceCard === HUNTER)).toBe(true)
    const exchange = resolveNonSkipChoice(session, bought)
    const sellBoth = sessionOptions(exchange).find(option => option.value.endsWith(':2'))!
    expect(sellBoth).toBeDefined()
    const sold = session.resolveChoice(0, sellBoth.value)
    expect(sold.ok, sold.error).toBe(true)
    expect(sold.state.round).toBe(5)
    expect(sold.state.players[0]!.resources).toMatchObject({ sheep: 0, begging: 0 })
    expect(sold.state.events.filter(event => event.type === 'resource.exchanged' && event.exchangeSource === BUYER))
      .toEqual([expect.objectContaining({ paid: { food: 4 }, gained: { sheep: 2 } })])
  })

  it.each([2, 4])('cannot recycle food from Hunter to buy again in a %i-player harvest', seats => {
    const { session, response } = harvest(2, true, seats)
    expect(sessionOptions(response).filter(o => o.sourceCard === BUYER)).toHaveLength(1)
    const bought = resolveNonSkipChoice(session, response)
    const i = bought.interaction
    if (i.stateId !== 'wait' || i.request.kind !== 'animal-reorg') throw new Error('Missing accommodation choice')
    const hunt = session.resolveChoice(0, 'confirm', { zones: i.request.zones })
    expect(sessionOptions(hunt).some(o => o.sourceCard === HUNTER)).toBe(true)
    const sold = resolveNonSkipChoice(session, resolveNonSkipChoice(session, hunt))
    expect(sold.ok, sold.error).toBe(true)
    expect(sessionOptions(sold).some(o => o.sourceCard === BUYER)).toBe(false)
    expect(sold.state.round).toBe(5)
    expect(sold.state.players[1]!.resources.food).toBe(7)
    expect(sold.state.events.filter(e => e.type === 'resource.moved' && e.sourceCardId === SLAUGHTERHOUSE)).toHaveLength(1)
  })

  it('counts both purchased sheep toward a played Breed Registry', () => {
    const registry = 'D036_BreedRegistry'
    const session = mixedSession(4, (state, owner) => {
      owner.occupationPlayed = [BUYER]
      owner.minorPlayed = [registry]
      owner.cardStates[registry] = { extraData: { boardSheep: 2 } }
      owner.resources.food = 8
      owner.rooms = 4
      owner.roomTiles.push({ row: 0, col: 0 }, { row: 0, col: 1 })
      owner.stableTiles = [{ row: 0, col: 2 }]
      for (const player of state.players) markAllWorkersUsed(state, player)
    })
    const bonuses = (response: ReturnType<typeof session.getState>) =>
      response.scores[0]!.categories.find(category => category.key === 'cardBonusVp')?.entries ?? []
    expect(bonuses(session.getState())).toContainEqual(expect.objectContaining({ cardId: registry, score: 3 }))
    const response = session.performRoundEnd()
    const offer = sessionOptions(response).find(option => option.effectPreview?.kind === 'resourceExchange'
      && option.effectPreview.resourcesGained?.sheep === 2)
    expect(offer).toBeDefined()
    let bought = session.resolveChoice(0, offer!.value)
    if (bought.interaction.stateId === 'wait' && bought.interaction.request.kind === 'animal-reorg') {
      bought = session.resolveChoice(0, 'confirm', { zones: bought.interaction.request.zones })
    }
    expect(bought.ok, bought.error).toBe(true)
    expect(bought.state.players[0]!.resources.sheep).toBe(3)
    expect(bought.state.players[0]!.cardStates[registry]?.infobox).toBe('4 / 2')
    expect(bonuses(bought)).not.toContainEqual(expect.objectContaining({ cardId: registry, score: 3 }))
  })

  it.each([1, 6])('does not charge for an unavailable or declined purchase with %i food', food => {
    const { session, response } = harvest(food)
    const result = food === 1 ? response : session.resolveChoice(0, '__skip__')
    expect(result.ok, result.error).toBe(true)
    expect(result.state.round).toBe(5)
    expect(result.state.events.some(e => e.sourceCardId === BUYER && e.type === 'resource.paid')).toBe(false)
    expect(result.state.players[1]!.resources.food).toBe(6)
  })
})
