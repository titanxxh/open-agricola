import { describe, expect, it } from 'vitest'
import { GameSession } from '../game/authoritative-session'
import { A143_Stonecutter } from '../../shared/cards/A/A143_Stonecutter'
import { B095_MasterBricklayer } from '../../shared/cards/B/B095_MasterBricklayer'
import { setWorkersAtHome } from '../../shared/domain/player'
import { revealRoundSpaces } from './_helpers/session-fixtures'

void A143_Stonecutter
void B095_MasterBricklayer

describe('A143 + B95 stacking', () => {
  const setup = (rooms: number) => {
    const session = new GameSession(42)
    const state = session.getState().state
    state.players = state.players.slice(0, 2)
    state.currentPlayerIndex = 0
    state.round = 1

    const player = state.players[0]!
    setWorkersAtHome(state, player, 2)
    player.occupationPlayed = ['A143_Stonecutter', 'B095_MasterBricklayer']
    player.rooms = rooms
    player.resources = {
      ...player.resources,
      wood: 0,
      clay: 0,
      reed: 2,
      stone: 5,
      food: 0,
    }
    if (!state.availableMajorImprovements.includes('Major_Basket')) {
      state.availableMajorImprovements.push('Major_Basket')
    }
    player.minorHand = ['__test_placeholder__']
    player.occupationHand = ['__test_placeholder__']
    state.players[1]!.minorHand = ['__test_placeholder__']
    state.players[1]!.occupationHand = ['__test_placeholder__']
    revealRoundSpaces(state, 'major-improvement')
    session.loadState(state)
    return session
  }

  it('combines Stonecutter (-1) and MasterBricklayer (-N rooms) on Major stone cost', () => {
    const session = setup(4)
    let resp = session.takeAction(0, 'major-improvement')
    expect(resp.ok).toBe(true)
    if (resp.interaction.stateId === 'wait' && resp.interaction.request.kind === 'choice') {
      const basket = resp.interaction.request.options?.find((o) => o.value === 'Major_Basket')
      if (basket) resp = session.resolveChoice(0, basket.value)
    }
    let steps = 0
    while (resp.interaction.stateId === 'wait' && steps < 8) {
      steps++
      if (resp.interaction.request.kind !== 'choice') break
      const next = resp.interaction.request.options?.find((o) => o.value !== 'cancel')
      if (!next) break
      resp = session.resolveChoice(0, next.value)
    }

    const after = resp.state.players[0]!
    expect(after.improvements).toContain('Major_Basket')
    expect(after.resources.reed).toBe(0)
    expect(after.resources.stone).toBe(5)
  })

  it('only Stonecutter applies when rooms=2 (B95 gives 0 discount)', () => {
    const session = setup(2)
    let resp = session.takeAction(0, 'major-improvement')
    if (resp.interaction.stateId === 'wait' && resp.interaction.request.kind === 'choice') {
      const basket = resp.interaction.request.options?.find((o) => o.value === 'Major_Basket')
      if (basket) resp = session.resolveChoice(0, basket.value)
    }
    let steps = 0
    while (resp.interaction.stateId === 'wait' && steps < 8) {
      steps++
      if (resp.interaction.request.kind !== 'choice') break
      const next = resp.interaction.request.options?.find((o) => o.value !== 'cancel')
      if (!next) break
      resp = session.resolveChoice(0, next.value)
    }
    const after = resp.state.players[0]!
    expect(after.resources.stone).toBe(4)
  })
})
