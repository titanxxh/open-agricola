import { describe, expect, it, onTestFinished } from 'vitest'
import { setWorkersAtHome } from '../../shared/domain/player'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import { confirmNextPlayer } from './_helpers/pending-confirms'
import { createWorkSession } from './_helpers/session-fixtures'
import { resolveNonSkipChoice } from './_helpers/trigger-select'

const TREE = 'D116_TreeInspector'
const TRAPPER = 'C180_Trapper'
const HUNTER = 'B179_WildBoarHunter'

const setup = (card: string, owner: number, treeOwner = owner) => {
  const session = createWorkSession({
    options: { playerCount: 5 },
    configure(state) {
      state.round = 3
      state.players.forEach((player, i) => setWorkersAtHome(state, player, i < 3 ? 1 : 0))
      state.players[owner]!.resources.food = 2
      state.players[owner]!.occupationPlayed = [card]
      state.players[treeOwner]!.occupationPlayed.push(TREE)
    },
  })
  onTestFinished(() => session.dispose())
  session.state.actionSpaces.find(space => space.id === TREE)!.resources.wood = 1
  return session
}

const finishTurn = (session: GameSession, actor: number, space: string) => {
  const response = session.takeAction(actor, space)
  expect(response.ok, response.error).toBe(true)
  expect(response.interaction).toMatchObject({ stateId: 'wait', request: { kind: 'confirm-next-player' } })
  const next = confirmNextPlayer(session)
  expect(next.ok, next.error).toBe(true)
  return next
}

const accept = (session: GameSession, offer: SessionResponse, card: string) => {
  expect(offer.ok, offer.error).toBe(true)
  expect(offer.interaction).toMatchObject({ stateId: 'wait', sourceCard: card })
  const result = resolveNonSkipChoice(session, offer)
  expect(result.ok, result.error).toBe(true)
  return result
}

describe('Wood accumulation occupancy including a personal space', () => {
  it.each([[TREE, 'forest'], ['forest', TREE]])('C180 buys a sheep when %s and then %s are occupied', (first, second) => {
    const session = setup(TRAPPER, 1, first === TREE ? 0 : 1)
    finishTurn(session, 0, first)
    const offer = session.takeAction(1, second)
    const result = accept(session, offer, TRAPPER)
    expect(result.state.players[1]!.resources).toMatchObject({ food: 1, sheep: 1 })
  })

  it('C180 ignores a clay pit occupied before the first wood space', () => {
    const session = setup(TRAPPER, 1)
    finishTurn(session, 0, 'clay-pit')
    const result = finishTurn(session, 1, TREE)
    expect(result.state.players[1]!.resources).toMatchObject({ food: 2, sheep: 0, wood: 1 })
  })

  it.each(['copse-56', 'clay-pit'])('B179 checks the threshold with forest, %s and Tree Inspector at return home', second => {
    const session = setup(HUNTER, 2)
    finishTurn(session, 0, 'forest')
    finishTurn(session, 1, second)
    const offer = finishTurn(session, 2, TREE)
    if (second === 'clay-pit') {
      expect(offer.state.round).toBe(4)
      expect(offer.state.players[2]!.resources).toMatchObject({ wood: 1, boar: 0 })
      return
    }
    const result = accept(session, offer, HUNTER)
    expect(result.state.players[2]!.resources).toMatchObject({ wood: 0, boar: 1 })
  })
})
