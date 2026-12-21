import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { familySize } from '../../shared/domain/player'
import { createWorkSession, revealRoundSpaces } from './_helpers/session-fixtures'

const CARD_ID = 'G091_RestlessFather'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 7091,
    configure: state => {
      state.round = 5
      revealRoundSpaces(state, 'wish-children')
      for (const player of state.players) {
        player.minorHand = ['__test_placeholder__']
        player.occupationHand = ['__test_placeholder__']
        player.minorPlayed = []
        player.occupationPlayed = []
        player.improvements = []
        player.cardStates = {}
        player.fields = []
      }
      const owner = state.players[0]!
      owner.rooms = 3
      owner.roomTiles = [{ row: 0, col: 0 }, { row: 1, col: 0 }, { row: 2, col: 0 }]
      configure(owner, state)
    },
  })
  sessions.push(session)
  return session
}

const offersCard = (response: SessionResponse) => response.interaction.stateId === 'wait'
  && (response.interaction.sourceCard === CARD_ID
    || (response.interaction.request.options ?? []).some(option => option.sourceCard === CARD_ID || option.value === CARD_ID))

describe('G091 Restless Father', () => {
  it('positive: after a Family Growth action the owner can plow one field', () => {
    const session = setup(player => { player.occupationPlayed = [CARD_ID] })
    const grown = session.takeAction(0, 'wish-children')
    expect(grown.ok, grown.error).toBe(true)
    expect(familySize(grown.state.players[0]!)).toBe(3)
    expect(offersCard(grown)).toBe(true)
    const plow = grown.interaction.stateId === 'wait'
      ? grown.interaction.request.options?.find(option => option.value !== '__skip__') : undefined
    const selecting = session.resolveChoice(0, plow!.value)
    expect(selecting.interaction).toMatchObject({ stateId: 'wait', request: { kind: 'farm-select' } })
    const response = session.commitSelectionChoice(0, { tile: { row: 0, col: 2 } })

    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.fields).toHaveLength(1)
  })

  it('negative: declining plows nothing, and other actions or the card in hand offer nothing', () => {
    const session = setup(player => { player.occupationPlayed = [CARD_ID] })
    const grown = session.takeAction(0, 'wish-children')
    expect(offersCard(grown)).toBe(true)
    const declined = session.resolveChoice(0, '__skip__')
    expect(declined.ok, declined.error).toBe(true)
    expect(declined.state.players[0]!.fields).toHaveLength(0)

    const other = setup(player => { player.occupationPlayed = [CARD_ID] }).takeAction(0, 'day-laborer')
    expect(other.ok, other.error).toBe(true)
    expect(offersCard(other)).toBe(false)

    const inHand = setup(player => { player.occupationHand = [CARD_ID] }).takeAction(0, 'wish-children')
    expect(inHand.ok, inHand.error).toBe(true)
    expect(familySize(inHand.state.players[0]!)).toBe(3)
    expect(offersCard(inHand)).toBe(false)
    expect(inHand.state.players[0]!.fields).toHaveLength(0)
  })
})
