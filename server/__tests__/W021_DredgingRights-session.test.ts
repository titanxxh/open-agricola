import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession } from '../game/authoritative-session'
import { createIrrigationGame, irrigationVariants, playFromHand } from './_helpers/irrigation-fixtures'

const CARD_ID = 'W021_DredgingRights'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

describe.each(irrigationVariants)('W021 Dredging Rights: %s', (_name, options) => {
  const game = (wood: number) => {
    const session = createIrrigationGame((_state, player) => {
      player.minorHand = [CARD_ID]
      Object.assign(player.resources, { wood, cider: 1 })
    }, options)
    sessions.push(session)
    return session
  }

  it('positive: gives 1 cider for 1 wood and passes to the left', () => {
    const { state } = playFromHand(game(1), CARD_ID)
    expect(state.players[0]!.resources).toMatchObject({ wood: 0, cider: 2 })
    expect(state.players[1]!.resources.cider).toBe(1)
    expect(state.players[1]!.minorHand).toContain(CARD_ID)
  })

  it('negative: without wood it stays in the hand and gives nothing', () => {
    const response = game(0).takeAction(0, 'meeting-place')
    expect(response.ok, response.error).toBe(true)
    expect(JSON.stringify(response.interaction)).not.toContain(CARD_ID)
    expect(response.state.players[0]!.resources.cider).toBe(1)
    expect(response.state.players[0]!.minorHand).toContain(CARD_ID)
  })
})
