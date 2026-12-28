import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { createWorkSession, revealRoundSpaces } from './_helpers/session-fixtures'
import { playImprovement } from './_helpers/card-play-lifecycle'
import { assertRejectedUnchanged } from './_helpers/negative-rule-audit'
import * as baking from './_helpers/audit/ae-negative-09-baking'

const CARD_ID = 'G061_PaperOven'
const sessions: GameSession[] = []
afterEach(() => {
  sessions.splice(0).forEach(session => session.dispose())
  baking.sessions.splice(0).forEach(session => session.dispose())
})

const setup = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 7061,
    configure: state => {
      state.availableMajorImprovements = []
      for (const player of state.players) {
        player.minorHand = ['__test_placeholder__']
        player.occupationHand = ['__test_placeholder__']
        player.minorPlayed = []
        player.occupationPlayed = []
        player.improvements = []
        player.cardStates = {}
        Object.assign(player.resources, { food: 0, clay: 0, reed: 0, grain: 0 })
      }
      revealRoundSpaces(state, 'grain-utilization')
      configure(state.players[0]!, state)
    },
  })
  sessions.push(session)
  return session
}

const options = (response: SessionResponse) =>
  response.interaction.stateId === 'wait' ? response.interaction.request.options ?? [] : []

describe('G061 Paper Oven', () => {
  it('positive: played, it may immediately bake 1 reed and 1 grain into 6 food', () => {
    const session = setup(player => {
      player.minorHand = [CARD_ID]
      Object.assign(player.resources, { clay: 2, reed: 2, grain: 2 })
    })
    let response = playImprovement(session, CARD_ID, 'meeting-place')
    expect(response.state.players[0]!.minorPlayed).toContain(CARD_ID)
    const bake = options(response).find(option => option.labelKey === 'actions.bake-bread.name')
    expect(bake?.effectPreview).toEqual({
      kind: 'bakeRecipes',
      recipes: [{
        sourceCard: CARD_ID,
        exchange: { kind: 'resourceExchange', resourcesPaid: { reed: 1, grain: 1 }, resourcesGained: { food: 6 } },
        quantityLimit: 1,
      }],
    })

    response = session.resolveChoice(0, bake!.value)

    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.resources).toMatchObject({ clay: 0, reed: 1, grain: 1, food: 6 })
    const exchanged = response.state.events.filter(event => event.type === 'resource.exchanged')
    expect(exchanged).toEqual([expect.objectContaining({ paid: { reed: 1, grain: 1 }, gained: { food: 6 }, exchangeSource: CARD_ID })])
    expect(response.state.log.filter(entry => entry.key === 'log.bakeBread')).toEqual([])
    expect(response.state.log.filter(entry => entry.key === 'log.actionDetail')
      .map(entry => (entry.params?.detailParts as { costs?: unknown } | undefined)?.costs))
      .toContainEqual({ reed: 1, grain: 1 })
  })

  it('negative: without reed the card neither bakes on play nor joins a Bake Bread action', () => {
    const alone = setup(player => {
      player.minorHand = [CARD_ID]
      Object.assign(player.resources, { clay: 2, grain: 2 })
    })
    const played = playImprovement(alone, CARD_ID, 'meeting-place')
    expect(played.state.players[0]!.minorPlayed).toContain(CARD_ID)
    expect(options(played).some(option => option.value === CARD_ID)).toBe(false)
    expect(played.state.players[0]!.resources).toMatchObject({ clay: 0, grain: 2, food: 0 })

    const withFireplace = setup(player => {
      player.minorPlayed = [CARD_ID]
      player.improvements = ['Major_Fireplace1']
      Object.assign(player.resources, { grain: 2 })
    })
    const response = withFireplace.takeAction(0, 'grain-utilization')
    expect(response.ok, response.error).toBe(true)
    expect(response.interaction).toMatchObject({ promptKey: 'ui.interactionBakeBreadCount' })
    expect(options(response).map(option => option.value)).toEqual(['count-Major_Fireplace1-1', 'count-Major_Fireplace1-2'])
    expect(withFireplace.resolveChoice(0, `bulk:${CARD_ID}=1`).ok).toBe(false)
    expect(withFireplace.getState().state.players[0]!.resources).toMatchObject({ grain: 2, food: 0 })
  })

  it('bakes once per Bake Bread action and rejects a plan its reed or grain cannot pay', () => {
    const session = setup(player => {
      player.minorPlayed = [CARD_ID]
      player.improvements = ['Major_Fireplace1']
      Object.assign(player.resources, { reed: 1, grain: 3 })
    })
    let response = session.takeAction(0, 'grain-utilization')
    expect(response.ok, response.error).toBe(true)
    expect(options(response).map(option => [option.value, option.quantityLimit])).toEqual([
      ['Major_Fireplace1', 3],
      [CARD_ID, 1],
    ])

    expect(session.resolveChoice(0, `bulk:${CARD_ID}=2`).ok).toBe(false)
    expect(session.resolveChoice(0, `count-${CARD_ID}-2`).ok).toBe(false)
    expect(session.resolveChoice(0, `bulk:Major_Fireplace1=3,${CARD_ID}=1`).ok).toBe(false)
    response = session.resolveChoice(0, `bulk:Major_Fireplace1=2,${CARD_ID}=1`)

    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.resources).toMatchObject({ reed: 0, grain: 0, food: 10 })
  })

  it.each([
    { source: 'D066_PotterCeramics', goods: { clay: 1 }, visited: false },
    { source: 'B067_HandTruck', goods: {}, visited: true },
  ])('grain from $source opens a Bake Bread action only when the reed is there too', ({ source, goods, visited }) => {
    const grainless = (reed: number) => setup((player, state) => {
      player.minorPlayed = [CARD_ID, source]
      Object.assign(player.resources, { ...goods, reed })
      if (visited) state.actionSpaces.find(space => space.id === 'forest')!.takenBy = [{ playerId: player.id, workerId: '1' }]
    })

    const noReed = grainless(0)
    expect(noReed.getActionAvailability(0)['grain-utilization']).toBe(false)
    assertRejectedUnchanged(noReed, () => noReed.takeAction(0, 'grain-utilization'))

    const withReed = grainless(1)
    let response = withReed.takeAction(0, 'grain-utilization')
    expect(response.ok, response.error).toBe(true)
    const exchange = options(response).find(option => option.sourceCard === source)
    if (exchange) response = withReed.resolveChoice(0, exchange.value)
    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.resources).toMatchObject({ clay: 0, reed: 0, grain: 0, food: 6 })
  })

  it('Winnowing Fan turns the grain into 6 food only when the reed is there too', () => {
    const { FAN, cardFood, fanChoice, finishHarvest, ok, opts, setup: fanSetup, values, workEnd } = baking
    const withReed = fanSetup(FAN, { round: 4, minor: [CARD_ID], resources: { reed: 1, grain: 1 } })
    let response = workEnd(withReed)
    expect(fanChoice(response)).toBe(true)
    expect(opts(response).map(option => option.effectPreview)).toEqual([
      { kind: 'resourceExchange', resourcesPaid: { reed: 1, grain: 1 }, resourcesGained: { food: 6 } },
      undefined,
    ])
    response = finishHarvest(withReed, ok(withReed.resolveChoice(0, opts(response)[0]!.value)))
    expect(values(response)).toMatchObject({ reed: 0, grain: 0, food: 22 })
    expect(cardFood(response, FAN)).toBe(6)

    const noReed = fanSetup(FAN, { round: 4, minor: [CARD_ID], resources: { grain: 1 } })
    const harvest = workEnd(noReed)
    expect(fanChoice(harvest)).toBe(false)
    expect(values(finishHarvest(noReed, harvest))).toMatchObject({ grain: 1 })

    const withIronOven = fanSetup(FAN, { round: 4, minor: [CARD_ID, 'E063_IronOven'], resources: { reed: 1, grain: 1 } })
    const both = workEnd(withIronOven)
    expect(opts(both).map(option => option.effectPreview)).toEqual([
      { kind: 'resourceExchange', resourcesPaid: { grain: 1 }, resourcesGained: { food: 6 } },
      undefined,
    ])
  })
})
