import { afterEach, describe, expect, it } from 'vitest'
import type { GameState, PlayerState } from '../../shared/contract/types'
import type { GameSession } from '../game/authoritative-session'
import { readCardResourceStats } from '../../shared/cards/helpers/card-state'
import { isOccupationCardId } from '../../shared/cards/helpers/card-type'
import { createPlayerActionSpaces } from '../../shared/cards/player-action-space'
import { createWorkSession } from './_helpers/session-fixtures'

const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

function setup(cardId: string, actor: number, configure: (visitor: PlayerState, state: GameState) => void) {
  const session = createWorkSession({ seed: 2201, configure: state => {
    state.round = 5
    state.currentPlayerIndex = actor
    state.players.forEach(player => {
      player.occupationPlayed = []
      player.minorPlayed = []
      player.cardStates = {}
      Object.assign(player.resources, { wood: 0, clay: 0, reed: 0, stone: 0, food: 0, grain: 0 })
    })
    const owner = state.players[0]!
    if (isOccupationCardId(cardId)) owner.occupationPlayed = [cardId]
    else owner.minorPlayed = [cardId]
    for (const space of createPlayerActionSpaces(state)) {
      if (!state.actionSpaces.some(existing => existing.id === space.id)) state.actionSpaces.push(space)
    }
    configure(state.players[actor]!, state)
  } })
  sessions.push(session)
  return session
}

const PAYMENTS = [
  { cardId: 'A039_Chapel', paid: { grain: 1 }, configure: (visitor: PlayerState) => { visitor.resources.grain = 1 } },
  { cardId: 'E081_AlchemistsLab', paid: { food: 1 }, configure: (visitor: PlayerState) => { Object.assign(visitor.resources, { food: 1, clay: 1 }) } },
  { cardId: 'D170_FoldBuilder', paid: { food: 1 }, configure: (visitor: PlayerState) => { Object.assign(visitor.resources, { food: 1, wood: 4 }) } },
] as const

describe('a payer transfer credits the card stat to its recipient', () => {
  it.each(PAYMENTS)('credits the payment on $cardId to the card owner, not the visitor', ({ cardId, paid, configure }) => {
    const session = setup(cardId, 1, configure)

    const response = session.takeAction(1, cardId)

    expect(response.ok, response.error).toBe(true)
    const [owner, visitor] = response.state.players
    expect(owner!.resources).toMatchObject(paid)
    expect(readCardResourceStats(owner!, cardId)?.gained).toMatchObject(paid)
    const visitorGained = readCardResourceStats(visitor!, cardId)?.gained ?? {}
    for (const resource of Object.keys(paid)) expect(visitorGained).not.toHaveProperty(resource)
  })

  it('keeps crediting the owner when the owner runs the transfer', () => {
    const session = setup('C051_FishingNet', 1, (visitor, state) => {
      visitor.resources.food = 1
      state.actionSpaces.find(space => space.id === 'fishing')!.resources.food = 2
    })

    const response = session.takeAction(1, 'fishing')

    expect(response.ok, response.error).toBe(true)
    const [owner, visitor] = response.state.players
    expect(owner!.resources.food).toBe(1)
    expect(readCardResourceStats(owner!, 'C051_FishingNet')?.gained).toEqual({ food: 1 })
    expect(readCardResourceStats(visitor!, 'C051_FishingNet')).toBeUndefined()
  })
})
