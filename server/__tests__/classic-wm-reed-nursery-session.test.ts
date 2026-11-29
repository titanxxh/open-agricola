import { afterEach, describe, expect, it } from 'vitest'
import { CWM104_ReedNursery } from '../../shared/cards/classic/CWM/CWM104_ReedNursery'
import { takeMajorImprovementFromSupply } from '../../shared/cards/major/supply'
import type { GameState } from '../../shared/contract/types'
import { buildSowFarmInteraction } from '../../shared/domain/farmyard-interaction'
import { markAllWorkersUsed } from '../../shared/domain/player'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import { confirmTurns } from './_helpers/classic-fl'
import { autoAdvanceRoundEnd } from './_helpers/round-end'
import { assertRejectedUnchanged } from './_helpers/session-assertions'
import { createWorkSession } from './_helpers/session-fixtures'

const NURSERY = CWM104_ReedNursery.meta.id
const BASKET = 'Major_Basket'

const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach((session) => session.dispose()))

function setup(configure: (state: GameState) => void, round = 5) {
  const session = createWorkSession({
    seed: 104,
    configure: (state) => {
      state.round = round
      const index = state.roundActionOrder.indexOf('grain-utilization')
      const first = state.roundActionOrder[0]!
      state.roundActionOrder[0] = 'grain-utilization'
      if (index > 0) state.roundActionOrder[index] = first
      for (const player of state.players) {
        player.fields = [{ row: 0, col: 2, stacks: [] }]
        Object.assign(player.resources, { reed: 1, grain: 1, vegetable: 0, food: 10 })
      }
      state.players[0]!.minorPlayed = [NURSERY]
      configure(state)
    },
  })
  sessions.push(session)
  return session
}

const sowCrops = (response: SessionResponse) => {
  const interaction = response.interaction
  if (interaction.stateId !== 'wait' || interaction.request.kind !== 'farm-select' || interaction.request.farm.farmType !== 'sow') {
    throw new Error('expected a sow selection')
  }
  return interaction.request.farm.selectableFields.map((field) => field.allowedCrops)
}

const nurseryScore = (response: Pick<SessionResponse, 'scores'>, cardId = NURSERY) =>
  response.scores[0]!.categories.find((category) => category.key === 'cardBonusVp')?.entries
    ?.find((entry) => 'cardId' in entry && entry.cardId === cardId)?.score ?? 0

describe('CWM104_ReedNursery session', () => {
  it('sows 1 reed into 3 on an ordinary field, like grain', () => {
    const session = setup(() => {})
    const offered = session.takeAction(0, 'grain-utilization')
    expect(offered.ok, offered.error).toBe(true)
    expect(sowCrops(offered)).toEqual([['grain', 'reed']])
    const sown = session.commitSelectionChoice(0, { crops: [{ row: 0, col: 2, crop: 'reed' }] })
    expect(sown.ok, sown.error).toBe(true)
    const owner = sown.state.players[0]!
    expect(owner.fields).toEqual([{ row: 0, col: 2, stacks: [{ kind: 'reed', remaining: 3 }] }])
    expect(owner.resources).toMatchObject({ reed: 0, grain: 1 })
    expect(sown.state.events.filter((event) => event.type === 'farm.sown')).toEqual([
      expect.objectContaining({ sows: [expect.objectContaining({ crop: 'reed', added: 3 })] }),
    ])
    expect(sown.state.log.map((entry) => entry.key)).toContain('log.sow')
  })

  it('lets reed alone make the sow action available', () => {
    const session = setup((state) => { state.players[0]!.resources.grain = 0 })
    const offered = session.takeAction(0, 'grain-utilization')
    expect(offered.ok, offered.error).toBe(true)
    expect(sowCrops(offered)).toEqual([['reed']])
  })

  it('does not offer reed to a player without the card, and rejects a reed sow', () => {
    const session = setup(() => {})
    confirmTurns(session, session.takeAction(0, 'day-laborer'))
    const offered = session.takeAction(1, 'grain-utilization')
    expect(offered.ok, offered.error).toBe(true)
    expect(sowCrops(offered)).toEqual([['grain']])
    const rejected = assertRejectedUnchanged(session, () =>
      session.commitSelectionChoice(1, { crops: [{ row: 0, col: 2, crop: 'reed' }] }))
    expect(rejected.state.players[1]!.fields[0]!.stacks).toEqual([])
  })

  it('passes a reed sow through farm-choice prevalidation only for the card owner', () => {
    const session = setup(() => {})
    const reed = { crops: [{ row: 0, col: 2, crop: 'reed' }] }
    expect(session.validateFarmChoice('sow', 'p1', reed)).toMatchObject({ valid: true })
    expect(session.validateFarmChoice('sow', 'p2', reed)).toMatchObject({ valid: false, error: 'INVALID_CROP' })
  })

  it('keeps reed out of a sow restricted to grain', () => {
    const session = setup(() => {})
    const crops = session.withCtx(() =>
      buildSowFarmInteraction(session.state.players[0]!, { cropType: 'grain' }))
    expect(crops).toMatchObject({ selectableFields: [{ allowedCrops: ['grain'] }] })
  })

  it('harvests 1 reed from a reed field in the field phase', () => {
    const session = setup((state) => {
      const owner = state.players[0]!
      owner.fields = [{ row: 0, col: 2, stacks: [{ kind: 'reed', remaining: 3 }] }]
      owner.resources.reed = 0
      state.players.forEach((player) => markAllWorkersUsed(state, player))
    }, 4)
    const harvested = autoAdvanceRoundEnd(session)
    const owner = harvested.state.players[0]!
    expect(owner.resources.reed).toBe(1)
    expect(owner.fields[0]!.stacks).toEqual([{ kind: 'reed', remaining: 2 }])
  })

  it('scores reed from fields first, then the supply', () => {
    const session = setup((state) => {
      const owner = state.players[0]!
      owner.fields = [{ row: 0, col: 2, stacks: [{ kind: 'reed', remaining: 2 }] }]
      owner.resources.reed = 3
    })
    expect(nurseryScore(session.getState())).toBe(2)
  })

  it('shares supply reed with the Basketmaker\'s Workshop at its best split', () => {
    const session = setup((state) => {
      const owner = state.players[0]!
      takeMajorImprovementFromSupply(state, BASKET)
      owner.improvements = [BASKET]
      owner.fields = [{ row: 0, col: 2, stacks: [{ kind: 'reed', remaining: 1 }] }]
      owner.resources.reed = 5
    })
    const scored = session.getState()
    // The field reed reaches Nursery level 1 for free; all 5 supply reed go to the Workshop.
    expect(nurseryScore(scored)).toBe(1)
    expect(nurseryScore(scored, BASKET)).toBe(3)
  })

  it('scores nothing without reed', () => {
    const session = setup((state) => { state.players[0]!.resources.reed = 0 })
    expect(nurseryScore(session.getState())).toBe(0)
  })
})
