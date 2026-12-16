import { afterEach, describe, it, expect } from 'vitest'
import type { GameSession } from '../game/authoritative-session'
import { setWorkersAtHome } from '../../shared/domain/player'
import { createWorkSession, revealRoundSpaces } from './_helpers/session-fixtures'

describe('improvement: pay fail idempotent', () => {
  const sessions: GameSession[] = []
  afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

  it('cannot afford major-improvement -> pending stays choice; player.improvements untouched', () => {
    const session = createWorkSession({
      configure: state => {
        state.currentPlayerIndex = 0
        const player = state.players[0]!
        setWorkersAtHome(state, player, 2)
        setWorkersAtHome(state, state.players[1]!, 0)
        player.resources = {
          ...player.resources,
          wood: 0, clay: 0, reed: 0, stone: 0, food: 0,
          grain: 0, vegetable: 0,
        }
        if (!state.availableMajorImprovements.includes('Major_Fireplace1')) {
          state.availableMajorImprovements.push('Major_Fireplace1')
        }
        revealRoundSpaces(state, 'major-improvement')
      },
    })
    sessions.push(session)
    const before = session.getState().state.players[0]!
    const beforeImprovements = [...before.improvements]
    const beforeMinorPlayed = [...before.minorPlayed]
    const beforeStats = before.stats?.totalMajorBuilt ?? 0
    const beforeAvail = [...session.getState().state.availableMajorImprovements]

    const resp = session.takeAction(0, 'major-improvement')
    expect(resp.ok).toBe(false)
    expect(resp.interaction.stateId).toBe('idle')
    const after = resp.state.players[0]!
    expect(after.improvements).toEqual(beforeImprovements)
    expect(after.minorPlayed).toEqual(beforeMinorPlayed)
    expect(after.stats?.totalMajorBuilt ?? 0).toBe(beforeStats)
    expect(resp.state.availableMajorImprovements).toEqual(beforeAvail)
  })

  it('mid-flow pay-fail keeps improvement finalizer uncommitted', () => {
    const session = createWorkSession({
      seed: 1,
      configure: state => {
        state.currentPlayerIndex = 0
        const player = state.players[0]!
        setWorkersAtHome(state, player, 2)
        setWorkersAtHome(state, state.players[1]!, 0)
        player.resources = { ...player.resources, wood: 2, clay: 2, stone: 2, food: 0 }
        player.minorHand = ['B065_GrainDepot']
        state.availableMajorImprovements = []
      },
    })
    sessions.push(session)
    const liveState = session.getState().state
    let resp = session.takeAction(0, 'major-improvement')
    expect(resp.ok).toBe(true)
    if (resp.interaction.promptKey !== 'prompt.selectPayment') {
      const opt = resp.interaction.request.options?.find((o) => o.value === 'B065_GrainDepot')
      expect(opt).toBeDefined()
      resp = session.resolveChoice(0, opt!.value)
    }
    expect(resp.interaction.promptKey).toBe('prompt.selectPayment')

    const payOption = resp.interaction.request.options?.find((o) => o.value.startsWith('pay:improvement:minor:B065_GrainDepot:1~'))
    expect(payOption).toBeDefined()
    liveState.players[0]!.resources = {
      ...liveState.players[0]!.resources,
      wood: 0,
      stone: 0,
      food: 0,
      clay: 0,
    }

    resp = session.resolveChoice(0, payOption!.value)

    expect(resp.ok).toBe(false)
    expect(resp.state.players[0]!.minorHand).toContain('B065_GrainDepot')
    expect(resp.state.players[0]!.minorPlayed).not.toContain('B065_GrainDepot')
    expect(resp.state.players[0]!.stats?.totalMinorBuilt ?? 0).toBe(0)
    expect(resp.state.futureMeeples.some((entry) => entry.cardId === 'B065_GrainDepot')).toBe(false)
  })
})
