import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { deriveVirtualTileCol } from '../../shared/cards/helpers/card-field'
import { readCardExtraData } from '../../shared/cards/helpers/card-state'
import { createWorkSession, revealRoundSpaces } from './_helpers/session-fixtures'

const CARD_ID = 'H070_PotatoDibber'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 8070,
    configure: state => {
      state.round = 3
      revealRoundSpaces(state, 'grain-utilization')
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

const sowing = (configure: (player: PlayerState) => void) => setup(player => {
  player.fields = [2, 3, 4].map(col => ({ row: 0, col, stacks: [] }))
  Object.assign(player.resources, { grain: 1, vegetable: 2 })
  configure(player)
})

const sow = (session: GameSession, crops: { row: number; col: number; crop: 'grain' | 'vegetable' }[]) => {
  const offer = session.takeAction(0, 'grain-utilization')
  expect(offer.interaction).toMatchObject({ stateId: 'wait', request: { kind: 'farm-select', farm: { farmType: 'sow' } } })
  const response = session.commitSelectionChoice(0, { crops })
  expect(response.ok, response.error).toBe(true)
  return response
}

describe('H070 Potato Dibber', () => {
  it('positive: each sown vegetable field gets one additional vegetable, grain fields do not', () => {
    const response = sow(sowing(player => { player.minorPlayed = [CARD_ID] }), [
      { row: 0, col: 2, crop: 'vegetable' }, { row: 0, col: 3, crop: 'vegetable' }, { row: 0, col: 4, crop: 'grain' },
    ])
    expect(response.state.players[0]!.fields.map(field => field.stacks)).toEqual([
      [{ kind: 'vegetable', remaining: 3 }], [{ kind: 'vegetable', remaining: 3 }], [{ kind: 'grain', remaining: 3 }],
    ])
    expect(response.state.players[0]!.resources).toMatchObject({ grain: 0, vegetable: 0 })
  })

  it('positive: a vegetable sown on a card field also gets one more', () => {
    const session = sowing(player => { player.minorPlayed = [CARD_ID, 'G071_DualField'] })
    const response = sow(session, [{ row: -1, col: deriveVirtualTileCol('G071_DualField', 0), crop: 'vegetable' }])
    expect(readCardExtraData<unknown[]>(response.state.players[0]!, 'G071_DualField', 'cardFieldStacks')?.[0])
      .toEqual({ crop: 'vegetable', remaining: 3 })
  })

  it('negative: with the card in hand a vegetable field holds the usual two', () => {
    const response = sow(sowing(player => { player.minorHand = [CARD_ID] }), [{ row: 0, col: 2, crop: 'vegetable' }])
    expect(response.state.players[0]!.fields[0]!.stacks).toEqual([{ kind: 'vegetable', remaining: 2 }])
  })
})
