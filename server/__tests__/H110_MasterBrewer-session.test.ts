import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { createWorkSession } from './_helpers/session-fixtures'

const CARD_ID = 'H110_MasterBrewer'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const harvest = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 8110,
    configure: state => {
      state.round = 4
      for (const player of state.players) {
        player.minorHand = ['__test_placeholder__']
        player.occupationHand = ['__test_placeholder__']
        player.minorPlayed = []
        player.occupationPlayed = []
        player.improvements = []
        player.cardStates = {}
        player.fields = []
        markAllWorkersUsed(state, player)
        Object.assign(player.resources, { food: 20, wood: 0, grain: 0, vegetable: 0, sheep: 0, boar: 0, cattle: 0 })
      }
      Object.assign(state.players[0]!.resources, { wood: 1, grain: 1 })
      configure(state.players[0]!, state)
    },
  })
  sessions.push(session)
  return session
}

const enterFeed = (session: GameSession) => {
  let response = session.performRoundEnd()
  for (let guard = 0; guard < 10 && response.interaction.stateId === 'wait'
    && response.interaction.request.kind !== 'feed'; guard += 1) {
    const skip = response.interaction.request.options?.find(option => option.value === '__skip__' || option.value === '__done__')
    expect(skip, JSON.stringify(response.interaction)).toBeDefined()
    response = session.resolveChoice(response.interaction.playerIndex, skip!.value)
  }
  expect(response.interaction).toMatchObject({ stateId: 'wait', playerIndex: 0, request: { kind: 'feed' } })
  return response
}

const selection = (exchangeIndex: number) => ({ sourceId: CARD_ID, exchangeIndex, count: 1, sourceName: 'Master Brewer' })

const feed = (session: GameSession, selections: ReturnType<typeof selection>[]): SessionResponse =>
  session.resolveChoice(0, 'confirm', { selections })

describe('H110 Master Brewer', () => {
  it('positive: turns one wood into two food in the feeding phase', () => {
    const session = harvest(player => { player.occupationPlayed = [CARD_ID] })
    enterFeed(session)
    const response = feed(session, [selection(0)])
    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.resources).toMatchObject({ wood: 0, grain: 1, food: 20 - 4 + 2 })
  })

  it('positive: turns one grain into three food in the feeding phase', () => {
    const session = harvest(player => { player.occupationPlayed = [CARD_ID] })
    enterFeed(session)
    const response = feed(session, [selection(1)])
    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.resources).toMatchObject({ wood: 1, grain: 0, food: 20 - 4 + 3 })
  })

  it('negative: both conversions in one harvest are rejected', () => {
    const session = harvest(player => { player.occupationPlayed = [CARD_ID] })
    enterFeed(session)
    const rejected = feed(session, [selection(0), selection(1)])
    expect(rejected.ok).toBe(false)
    expect(session.getState().state.players[0]!.resources).toMatchObject({ wood: 1, grain: 1 })
  })

  it('negative: the card in hand offers no conversion', () => {
    const session = harvest(player => {
      player.occupationHand = [CARD_ID]
      player.resources.grain = 0
    })
    const response = session.performRoundEnd()
    expect(response.ok, response.error).toBe(true)
    expect(response.interaction.stateId === 'wait' && response.interaction.request.kind === 'feed'
      && response.interaction.playerIndex === 0).toBe(false)
    expect(response.state.players[0]!.resources).toMatchObject({ wood: 1, food: 16 })
  })
})
