import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import { setWorkersAtHome } from '../../shared/domain/player'
import { createWorkSession, revealRoundSpaces } from './_helpers/session-fixtures'

const CARD_ID = 'A119_FirewoodCollector'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(s => s.dispose()))

const sowGrainUtilization = (occupations: string[]) => {
  const s = createWorkSession({ seed: 9406, configure: state => {
    state.round = 6
    state.currentPlayerIndex = 0
    for (const p of state.players) {
      setWorkersAtHome(state, p, 2)
      Object.assign(p, { minorHand: ['__test_placeholder__'], occupationHand: ['__test_placeholder__'], minorPlayed: [], occupationPlayed: [], improvements: [], cardStates: {}, fields: [], pastures: [], fenceSegments: [], stableTiles: [], stableAnimals: {}, houseAnimals: {} })
      Object.assign(p.resources, { wood: 0, clay: 0, reed: 0, stone: 0, food: 10, grain: 0, vegetable: 0, sheep: 0, boar: 0, cattle: 0 })
    }
    const owner = state.players[0]!
    owner.occupationPlayed = occupations
    owner.minorPlayed = ['H075_ClutchDrive']
    Object.assign(owner.resources, { wood: 2, grain: 1 })
    owner.fields = [{ row: 0, col: 2, stacks: [] }]
    revealRoundSpaces(state, 'grain-utilization')
    const index = state.roundActionOrder.indexOf('grain-utilization')
    state.roundActionOrder[index] = state.roundActionOrder[2]!
    state.roundActionOrder[2] = 'grain-utilization'
  } })
  sessions.push(s)
  let r: SessionResponse = s.takeAction(0, 'grain-utilization')
  for (let i = 0; i < 6 && r.ok && r.interaction.stateId === 'wait' && r.interaction.request.kind === 'choice'; i++) {
    const sow = r.interaction.request.options.find(o => o.labelKey === 'actions.sow.name') ?? r.interaction.request.options.find(o => !o.value.startsWith('__'))
    if (!sow) break
    r = s.resolveChoice(0, sow.value)
  }
  expect(r.interaction.stateId === 'wait' && r.interaction.request.kind).toBe('farm-select')
  r = s.commitSelectionChoice(0, { crops: [{ row: 0, col: 2, crop: 'grain' }] })
  expect(r.ok, r.ok ? '' : r.error).toBe(true)
  return r
}

describe('A119_FirewoodCollector pays at the end of the turn', () => {
  it('its wood arrives after H075_ClutchDrive has read the supply', () => {
    const r = sowGrainUtilization([CARD_ID])
    expect(r.interaction.stateId === 'wait' && r.interaction.request.kind).toBe('confirm-next-player')
    expect(r.state.players[0]!.resources.wood).toBe(3)
  })

  it('without the card H075_ClutchDrive still sees 2 wood and pays nothing', () => {
    const r = sowGrainUtilization([])
    expect(r.state.players[0]!.resources.wood).toBe(2)
  })
})
