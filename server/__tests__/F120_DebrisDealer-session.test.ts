import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { createWorkSession, revealRoundSpaces } from './_helpers/session-fixtures'

const CARD_ID = 'F120_DebrisDealer'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 6120,
    configure: state => {
      state.round = 6
      revealRoundSpaces(state, 'house-redevelopment')
      for (const player of state.players) {
        player.minorHand = ['__test_placeholder__']
        player.occupationHand = ['__test_placeholder__']
        player.minorPlayed = []
        player.occupationPlayed = []
        player.improvements = []
        player.cardStates = {}
        Object.assign(player.resources, { food: 0, wood: 0, clay: 0, reed: 0, stone: 0, grain: 0, vegetable: 0 })
      }
      configure(state.players[0]!, state)
    },
  })
  sessions.push(session)
  return session
}

const renovate = (session: GameSession, actor: number, target: 'clay' | 'stone') => {
  let response = session.takeAction(actor, 'house-redevelopment')
  expect(response.ok, response.error).toBe(true)
  if (response.interaction.stateId === 'wait' && response.interaction.promptKey === 'ui.interactionChooseRenovationTarget') {
    response = session.resolveChoice(actor, target)
    expect(response.ok, response.error).toBe(true)
  }
  expect(response.state.players[actor]!.houseType).toBe(target)
  return response
}

const renovation = (actor: number, from: 'wood' | 'clay', ownerHouse: 'wood' | 'clay' | 'stone') => setup((player, state) => {
  player.occupationPlayed = [CARD_ID]
  player.houseType = ownerHouse
  state.currentPlayerIndex = actor
  const renovator = state.players[actor]!
  renovator.houseType = from
  Object.assign(renovator.resources, { [from === 'wood' ? 'clay' : 'stone']: 2, reed: 1 })
})

describe('F120 Debris Dealer', () => {
  it('positive: renovating the own clay house gives two clay', () => {
    const response = renovate(renovation(0, 'clay', 'clay'), 0, 'stone')
    expect(response.state.players[0]!.resources).toMatchObject({ wood: 0, clay: 2 })
  })

  it.each([
    { owner: 'clay', from: 'wood', target: 'clay', total: { wood: 2, clay: 0 } },
    { owner: 'clay', from: 'clay', target: 'stone', total: { wood: 0, clay: 2 } },
    { owner: 'stone', from: 'wood', target: 'clay', total: { wood: 2, clay: 0 } },
    { owner: 'stone', from: 'clay', target: 'stone', total: { wood: 0, clay: 2 } },
  ] as const)('positive: an owner in a $owner house profits when another player renovates a $from house', ({ owner, from, target, total }) => {
    const response = renovate(renovation(1, from, owner), 1, target)
    expect(response.state.players[0]!.resources).toMatchObject(total)
    expect(response.state.players[1]!.resources).toMatchObject({ wood: 0, clay: 0 })
  })

  it('negative: an owner in a wooden house gets nothing from another player\'s renovation', () => {
    const response = renovate(renovation(1, 'clay', 'wood'), 1, 'stone')
    expect(response.state.players[0]!.resources).toMatchObject({ wood: 0, clay: 0 })
  })

  it('negative: renovating the own wooden house gives nothing', () => {
    const response = renovate(renovation(0, 'wood', 'wood'), 0, 'clay')
    expect(response.state.players[0]!.resources).toMatchObject({ wood: 0, clay: 0 })
  })
})
