import { afterEach, describe, expect, it } from 'vitest'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { getUnusedFarmyardTilePositions } from '../../shared/domain/farmyard-usage-core'
import type { GameSession } from '../game/authoritative-session'
import { enclose, purchase } from './_helpers/audit/ae-negative-05-housing'
import { assertRejectedUnchanged } from './_helpers/negative-rule-audit'
import { createWorkSession } from './_helpers/session-fixtures'

const STABLE = 'C002_Stable'
const BEEKEEPER = 'CWM005_BeeKeeper'

const fillFields = (player: PlayerState) => {
  player.fields = getUnusedFarmyardTilePositions(player).map(tile => ({ ...tile, stacks: [] }))
}

describe.each([STABLE, BEEKEEPER])('%s mandatory stable', card => {
  const sessions: GameSession[] = []
  afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

  const setup = (configure: (player: PlayerState, state: GameState) => void) => {
    const session = createWorkSession({ seed: 2228, configure(state) {
      state.round = 10
      const player = state.players[0]!
      player.minorHand = [STABLE]
      player.occupationHand = [BEEKEEPER]
      player.resources.wood = 1
      player.resources.food = 1
      configure(player, state)
    } })
    sessions.push(session)
    return session
  }

  const expectUnavailable = (session: GameSession) => {
    if (card === BEEKEEPER) {
      assertRejectedUnchanged(session, () => session.takeAction(0, 'lessons'))
      return
    }
    const response = session.takeAction(0, 'meeting-place')
    expect(response.ok, response.error).toBe(true)
    expect(response.interaction).toMatchObject({ stateId: 'wait', request: { kind: 'confirm-next-player' } })
    expect(response.state.players[0]!.minorHand).toContain(STABLE)
    expect(response.state.players[0]!.resources.wood).toBe(1)
    expect(response.state.players[1]!.minorHand).not.toContain(STABLE)
  }

  it('cannot spend the last stable reserved for a later round', () => {
    expectUnavailable(setup((player, state) => {
      player.stableTiles = [1, 2, 3].map(col => ({ row: 0, col }))
      player.occupationPlayed = ['A089_StablePlanner']
      state.futureMeeples.push({ id: 'stable-11', cardId: 'A089_StablePlanner', playerId: player.id,
        round: 11, resources: { stable: 1 }, actionId: null })
    }))
  })

  it('cannot be played with no room for a stable', () => {
    expectUnavailable(setup(fillFields))
  })

  it('cannot be played when the only space outside rooms and fields is locked', () => {
    expectUnavailable(setup(player => {
      player.minorPlayed = ['CWM081_FishPond']
      player.farmyardSpaceStates = [{
        sourceCardId: 'CWM081_FishPond', kind: 'blocked-farmyard-space',
        spaceKey: '0-4', resources: { clay: 1 }, blocksPlacement: true,
      }]
      fillFields(player)
    }))
  })

  it('can build on the only remaining legal tile inside a pasture', () => {
    const session = setup(player => {
      enclose(player)
      fillFields(player)
    })
    const pending = card === STABLE ? purchase(session, card, 'meeting-place') : session.takeAction(0, 'lessons')
    expect(pending.interaction).toMatchObject({ stateId: 'wait', request: { kind: 'farm-select' } })
    const target = { row: 0, col: 3 }
    const built = session.commitSelectionChoice(0, { stables: [target] })
    expect(built.ok, built.error).toBe(true)
    expect(built.state.players[0]!.stableTiles).toEqual([target])
    if (card === STABLE) expect(built.state.players[1]!.minorHand).toContain(card)
    else expect(built.state.players[0]!.occupationPlayed).toContain(card)
  })
})
