import { afterEach, describe, expect, it } from 'vitest'
import type { GameState } from '../../shared/contract/types'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import { cardSession, disposeCardSessions, goodsOf, ok, stock } from './_helpers/single-card-session'

const id = 'H074_Spinney'
afterEach(disposeCardSessions)

const setup = (wood: number, configure?: (state: GameState) => void, seat = 1): GameSession => cardSession({}, (player, state) => {
  player.minorPlayed = [id]
  state.currentPlayerIndex = seat
  stock(state, 'forest', { wood })
  configure?.(state)
})

const pending = (response: SessionResponse) =>
  response.interaction.stateId === 'wait' ? response.interaction.request.kind : response.interaction.stateId
const forestWood = (response: SessionResponse) => response.state.actionSpaces.find(space => space.id === 'forest')!.resources.wood

describe('H074 Spinney', () => {
  it('takes 1 wood from the Forest before another player uses it', () => {
    const r = ok(setup(3).takeAction(1, 'forest'))
    expect(goodsOf(r, 0).wood).toBe(1)
    expect(goodsOf(r, 1).wood).toBe(2)
    expect(forestWood(r)).toBe(0)
    expect(pending(r)).toBe('confirm-next-player')
  })

  it('takes the last wood and the other player still finishes a normal use with no wood', () => {
    const s = setup(1, state => {
      state.players[0]!.minorPlayed.push('E066_BarnShed')
      state.players[1]!.minorPlayed = ['A042_ForestLakeHut']
    })
    const r = ok(s.takeAction(1, 'forest'))
    expect(pending(r)).toBe('confirm-next-player')
    expect(goodsOf(r, 0)).toMatchObject({ wood: 1, grain: 1 })
    expect(goodsOf(r, 1)).toMatchObject({ wood: 0, food: 1 })
    expect(r.state.actionSpaces.find(space => space.id === 'forest')!.takenBy).toHaveLength(1)
  })

  it('does nothing when its owner uses the Forest', () => {
    const r = ok(setup(3, undefined, 0).takeAction(0, 'forest'))
    expect(goodsOf(r, 0).wood).toBe(3)
  })

  it('does nothing when another player uses a different accumulation space', () => {
    const s = setup(3, state => stock(state, 'clay-pit', { clay: 2 }))
    const r = ok(s.takeAction(1, 'clay-pit'))
    expect(goodsOf(r, 0).wood).toBe(0)
    expect(goodsOf(r, 1).clay).toBe(2)
    expect(forestWood(r)).toBe(3)
  })

  it('keeps an empty Forest closed to placement', () => {
    const s = setup(0)
    expect(s.getActionAvailability(1).forest).toBe(false)
    expect(s.takeAction(1, 'forest').ok).toBe(false)
  })
})
