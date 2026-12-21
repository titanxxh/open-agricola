import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { createWorkSession } from './_helpers/session-fixtures'
import { confirmPlayerSwitch } from './_helpers/pending-confirms'

const CARD_ID = 'F144_HarborMaster'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (actor: number, configure: (owner: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 6144,
    configure: state => {
      state.currentPlayerIndex = actor
      state.players.forEach((player, seat) => {
        player.startPlayer = seat === actor
        player.minorHand = ['__test_placeholder__']
        player.occupationHand = ['__test_placeholder__']
        player.minorPlayed = []
        player.occupationPlayed = []
        player.improvements = []
        player.cardStates = {}
        Object.assign(player.resources, { food: 0, reed: 0, wood: 0 })
      })
      state.actionSpaces.find(space => space.id === 'fishing')!.resources.food = 2
      configure(state.players[0]!, state)
    },
  })
  sessions.push(session)
  return session
}

const settle = (session: GameSession, response: SessionResponse) => {
  let current = response
  for (let guard = 0; guard < 4 && current.interaction.stateId === 'wait'
    && current.interaction.request.kind === 'confirm-player-switch'; guard += 1) current = confirmPlayerSwitch(session)
  return current
}

const cardMoves = (response: SessionResponse) => response.state.events
  .filter(event => event.type === 'resource.moved' && event.sourceCardId === CARD_ID)

describe('F144 Harbor Master', () => {
  it('positive: the owner fishing also gets 1 reed', () => {
    const session = setup(0, owner => { owner.occupationPlayed = [CARD_ID] })
    const response = settle(session, session.takeAction(0, 'fishing'))

    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.resources).toMatchObject({ food: 2, reed: 1 })
    expect(cardMoves(response)).toHaveLength(1)
  })

  it('positive: another player fishing gives the owner 1 reed and 1 food', () => {
    const session = setup(1, owner => { owner.occupationPlayed = [CARD_ID] })
    const response = settle(session, session.takeAction(1, 'fishing'))

    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[1]!.resources).toMatchObject({ food: 2, reed: 0 })
    expect(response.state.players[0]!.resources).toMatchObject({ food: 1, reed: 1 })
  })

  it('negative: other spaces, or the card in hand, give nothing', () => {
    const other = setup(0, owner => { owner.occupationPlayed = [CARD_ID] })
    const forest = settle(other, other.takeAction(0, 'forest'))
    expect(forest.ok, forest.error).toBe(true)
    expect(forest.state.players[0]!.resources.reed).toBe(0)
    expect(cardMoves(forest)).toHaveLength(0)

    const inHand = setup(1, owner => { owner.occupationHand = [CARD_ID] })
    const response = settle(inHand, inHand.takeAction(1, 'fishing'))
    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.resources).toMatchObject({ food: 0, reed: 0 })
    expect(cardMoves(response)).toHaveLength(0)
  })
})
