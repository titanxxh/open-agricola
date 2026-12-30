import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession } from '../game/authoritative-session'
import { createIrrigationGame, irrigationVariants, playFromHand } from './_helpers/irrigation-fixtures'

const CARD_ID = 'W017_StaffPole'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

describe.each(irrigationVariants)('W017 Staff Pole: %s', (_name, options) => {
  const play = (canals: string[]) => {
    const session = createIrrigationGame((state, player) => {
      player.minorHand = [CARD_ID]
      Object.assign(player.resources, { stone: 1, clay: 0 })
      player.canals = canals
      state.players[1]!.canals = ['H-1-4', 'V-0-4', 'H-2-4']
    }, options)
    sessions.push(session)
    return playFromHand(session, CARD_ID)
  }

  it('positive: gives 1 clay for each canal and passes to the left', () => {
    const { state } = play(['H-1-4', 'V-0-4'])
    expect(state.players[0]!.resources).toMatchObject({ stone: 0, clay: 2 })
    expect(state.players[0]!.minorHand).not.toContain(CARD_ID)
    expect(state.players[1]!.minorHand).toContain(CARD_ID)
  })

  it('negative: the river and the canals of another player give nothing', () => {
    const { state } = play([])
    expect(state.players[0]!.resources).toMatchObject({ stone: 0, clay: 0 })
    expect(state.players[1]!.minorHand).toContain(CARD_ID)
    expect(state.events.some(event => event.type === 'resource.moved' && event.sourceCardId === CARD_ID)).toBe(false)
  })
})
