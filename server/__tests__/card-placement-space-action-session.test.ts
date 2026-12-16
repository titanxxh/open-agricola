import { afterEach, describe, expect, it } from 'vitest'
import type { GameState } from '../../shared/contract/types'
import { recordRoundPlacement } from '../../shared/cards/helpers/round-placement'
import { createDefaultRoomTiles } from '../../shared/domain/farmyard-geometry'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import { sessionOptions } from './_helpers/card-regression-session'
import { chooseBranch, confirmTurns } from './_helpers/classic-fl'
import { choose } from './_helpers/card-play-lifecycle'
import { createWorkSession } from './_helpers/session-fixtures'

const CHAPLAIN = 'CFL057_Chaplain'
const KINDLING = 'CWM093_Kindling'
const FIREPLACE = 'Major_Fireplace1'
const BUILDING = ['wood', 'clay', 'reed', 'stone'] as const

const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const chaplainSession = (configure: (state: GameState) => void) => {
  const session = createWorkSession({
    seed: 6100,
    options: { playerCount: 2 },
    configure: state => {
      state.round = 7
      state.currentPlayerIndex = 1
      const owner = state.players[0]!
      const opponent = state.players[1]!
      owner.occupationPlayed = [CHAPLAIN]
      for (const resource of BUILDING) owner.resources[resource] = 0
      opponent.rooms = 3
      opponent.roomTiles = createDefaultRoomTiles(3)
      const placed = owner.workers.find(worker => worker.isActive)!
      const space = state.actionSpaces.find(entry => entry.id === 'day-laborer')!
      space.takenBy.push({ playerId: owner.id, workerId: placed.id })
      recordRoundPlacement(owner, space.id, placed.id)
      configure(state)
    },
  })
  sessions.push(session)
  return session
}

const placeWithChaplain = (session: GameSession, spaceId: string) => {
  const grown = session.takeAction(1, 'wish-children')
  expect(grown.ok, grown.error).toBe(true)
  const offer = confirmTurns(session, grown)
  expect(offer.interaction).toMatchObject({ stateId: 'wait', playerIndex: 0, sourceCard: CHAPLAIN })
  return choose(session, chooseBranch(session, offer), spaceId)
}

const takeMinorAction = (session: GameSession, response: SessionResponse) => {
  const minor = sessionOptions(response).find(option => option.labelKey === 'actions.improvement.name')
  expect(minor, JSON.stringify(response.interaction)).toBeDefined()
  return choose(session, response, minor!.value)
}

describe('a person placed by a card takes the action of the space it enters', () => {
  it('positive: Kindling builds a Fireplace as a minor improvement on a Meeting Place reached through Chaplain', () => {
    const session = chaplainSession(state => {
      state.players[0]!.minorPlayed = [KINDLING]
      state.players[0]!.resources.clay = 2
    })
    const menu = takeMinorAction(session, placeWithChaplain(session, 'meeting-place'))
    const built = choose(session, menu, FIREPLACE)
    const owner = built.state.players[0]!
    expect(owner.improvements).toContain(FIREPLACE)
    expect(owner.improvementTypeOverrides?.[FIREPLACE]).toBe('minor')
    expect(owner.resources.clay).toBe(1)
  })

  it('negative: Kindling still builds a Fireplace as a major improvement on a Major Improvement space reached through Chaplain', () => {
    const session = chaplainSession(state => {
      state.players[0]!.minorPlayed = [KINDLING]
      state.players[0]!.resources.clay = 2
    })
    let menu = placeWithChaplain(session, 'major-improvement')
    if (!sessionOptions(menu).some(option => option.value === FIREPLACE)) menu = chooseBranch(session, menu)
    const built = choose(session, menu, FIREPLACE)
    const owner = built.state.players[0]!
    expect(owner.improvements).toContain(FIREPLACE)
    expect(owner.improvementTypeOverrides?.[FIREPLACE]).toBeUndefined()
    expect(owner.resources.clay).toBe(1)
  })
})
