import { describe, expect, it } from 'vitest'
import { GameSession } from '../game/authoritative-session'
import { setWorkersAtHome } from '../../shared/domain/player'
import { readCardResourceStats } from '../../shared/cards/helpers/card-state'
import { C122_Bricklayer } from '../../shared/cards/C/C122_Bricklayer'
import { stabilizeRandomHands } from './_helpers/stabilize-random-hands'
import { revealRoundSpaces } from './_helpers/session-fixtures'

const CARD_ID = 'C122_Bricklayer'

describe('payment stats: bonus saved attribution (session)', () => {
  const setup = () => {
    const session = new GameSession(42)
    stabilizeRandomHands(session.state.players)
    const state = session.getState().state
    state.players = state.players.slice(0, 2)
    state.currentPlayerIndex = 0
    state.round = 6

    const owner = state.players[0]!
    owner.occupationPlayed.push(CARD_ID)
    owner.houseType = 'wood'
    owner.rooms = 2
    owner.resources = {
      ...owner.resources,
      wood: 0,
      clay: 1,
      stone: 0,
      reed: 1,
      grain: 0,
      vegetable: 0,
    }
    owner.activeModifiers = [
      ...(C122_Bricklayer.impl.modifiers ?? []),
    ]
    setWorkersAtHome(state, owner, 2)
    revealRoundSpaces(state, 'house-redevelopment')

    session.loadState(state)
    return session
  }

  const walkRenovate = (session: GameSession) => {
    let resp = session.takeAction(0, 'house-redevelopment')
    expect(resp.ok).toBe(true)
    let guard = 8
    while (guard-- > 0 && resp.interaction.stateId === 'wait') {
      const promptKey = resp.interaction.promptKey
      if (promptKey === 'ui.interactionChooseRenovationTarget') {
        resp = session.resolveChoice(0, 'clay')
        continue
      }
      const skip = resp.interaction.request.options?.find(
        (opt) => opt.value === '__skip__' || opt.value === 'skip',
      )
      if (skip) {
        resp = session.resolveChoice(0, skip.value)
        continue
      }
      break
    }
    return resp
  }

  it("attributes saved.clay to C122_Bricklayer when its renovation bonus is taken", () => {
    const session = setup()
    const resp = walkRenovate(session)
    expect(resp.ok).toBe(true)

    const player = resp.state.players[0]!
    expect(player.houseType).toBe('clay')
    expect(player.resources.clay).toBe(0)
    expect(player.resources.reed).toBe(0)

    const stats = readCardResourceStats(player, CARD_ID)
    expect(stats).toBeDefined()
    expect(stats!.saved).toEqual({ clay: 1 })
  })

  it('does NOT credit a different cost-type modifier even when its cardId appears in activeModifiers', () => {
    const session = setup()
    const resp = walkRenovate(session)
    expect(resp.ok).toBe(true)
    const stats = readCardResourceStats(resp.state.players[0]!, CARD_ID)
    expect(stats!.saved).toEqual({ clay: 1 })
    expect(stats!.saved.clay).not.toBe(3)
  })
})
