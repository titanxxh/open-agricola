import { afterEach, describe, expect, it } from 'vitest'
import { takeMajorImprovementFromSupply } from '../../shared/cards/major/supply'
import { emptyResources } from '../../shared/contract/state-constants'
import type { GameState } from '../../shared/contract/types'
import type { GameSession } from '../game/authoritative-session'
import { bonusScore, playImprovement } from './_helpers/card-play-lifecycle'
import { playMinor } from './_helpers/card-regression-session'
import { createWorkSession } from './_helpers/session-fixtures'

const SHOP = 'CWM086_GlassblowersShop'
const POTTERY = 'Major_Pottery'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

function setup(configure: (state: GameState) => void, playerCount = 2) {
  const session = createWorkSession({
    seed: 860,
    options: { playerCount },
    configure: state => {
      state.round = 4
      const player = state.players[0]!
      player.minorHand = [SHOP]
      player.resources = { ...emptyResources }
      configure(state)
    },
  })
  sessions.push(session)
  return session
}

describe("Glassblower's Shop", () => {
  it.each([0, 1])('returns Pottery as the entire payment with %i clay and stone', amount => {
    const session = setup(state => {
      takeMajorImprovementFromSupply(state, POTTERY)
      const player = state.players[0]!
      player.improvements = [POTTERY]
      Object.assign(player.resources, { clay: amount, stone: amount })
    })
    const response = playMinor(session, SHOP)
    expect(response.ok, response.error).toBe(true)
    const player = response.state.players[0]!
    expect(player.minorPlayed).toContain(SHOP)
    expect(player.improvements).not.toContain(POTTERY)
    expect(response.state.availableMajorImprovements.filter(id => id === POTTERY)).toHaveLength(1)
    expect(player.resources).toMatchObject({ clay: amount, stone: amount })
  })

  it('does not accept resources instead of Pottery', () => {
    const session = setup(state => {
      Object.assign(state.players[0]!.resources, { clay: 1, stone: 1 })
    })
    const response = playMinor(session, SHOP)
    const player = response.state.players[0]!
    expect(player.minorHand).toContain(SHOP)
    expect(player.minorPlayed).not.toContain(SHOP)
    expect(player.resources).toMatchObject({ clay: 1, stone: 1 })
  })

  it.each([
    [1, 0], [2, 1], [3, 1], [4, 2], [5, 3], [8, 3], [12, 3],
  ])('with %i clay after buying Pottery again, only the Shop earns %i bonus points', (clay, points) => {
    const session = setup(state => {
      const player = state.players[0]!
      player.minorHand = ['__test_placeholder__']
      player.minorPlayed = [SHOP]
      Object.assign(player.resources, { clay: clay + 2, stone: 2 })
    })
    const response = playImprovement(session, POTTERY)
    const player = response.state.players[0]!
    expect(player.improvements).toContain(POTTERY)
    expect(player.resources).toMatchObject({ clay, stone: 0 })
    expect(bonusScore(response, SHOP)).toBe(points)
    expect(bonusScore(response, POTTERY)).toBe(0)
    expect(response.scores?.[0]?.categories.find(category => category.key === 'cards')?.total).toBe(5)
  })

  it('also limits the six-player copy without changing another player’s Pottery', () => {
    const session = setup(state => {
      takeMajorImprovementFromSupply(state, POTTERY)
      const opponent = state.players[1]!
      opponent.improvements = [POTTERY]
      opponent.resources.clay = 8
      const player = state.players[0]!
      player.minorHand = ['__test_placeholder__']
      player.minorPlayed = [SHOP]
      Object.assign(player.resources, { clay: 10, stone: 3 })
    }, 6)
    const response = playImprovement(session, 'Major_Pottery2')
    expect(response.state.players[0]!.improvements).toContain('Major_Pottery2')
    expect(bonusScore(response, SHOP)).toBe(3)
    expect(bonusScore(response, 'Major_Pottery2')).toBe(0)
    expect(bonusScore(response, POTTERY, 1)).toBe(3)
  })

  it('keeps the normal Pottery bonus when the Shop is only in hand', () => {
    const session = setup(state => {
      takeMajorImprovementFromSupply(state, POTTERY)
      const player = state.players[0]!
      player.improvements = [POTTERY]
      player.resources.clay = 8
    })
    expect(bonusScore(session.getState(), POTTERY)).toBe(3)
  })
})
