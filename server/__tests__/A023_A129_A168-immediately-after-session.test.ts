import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { setWorkersAtHome } from '../../shared/domain/player'
import { createWorkSession, revealRoundSpaces } from './_helpers/session-fixtures'
import { orderReactionsManually } from './_helpers/trigger-select'

const WORK_CERTIFICATE = 'A082_WorkCertificate'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(s => s.dispose()))

const setup = (playerCount: number, configure: (state: GameState, owner: PlayerState) => void) => {
  const s = createWorkSession({ seed: 9409, options: { playerCount }, configure: state => {
    state.round = 5
    state.currentPlayerIndex = 0
    orderReactionsManually(state)
    for (const p of state.players) {
      setWorkersAtHome(state, p, 2)
      Object.assign(p, { minorHand: ['__test_placeholder__'], occupationHand: ['__test_placeholder__'], minorPlayed: [], occupationPlayed: [], improvements: [], cardStates: {}, fields: [], pastures: [], fenceSegments: [], stableTiles: [], stableAnimals: {}, houseAnimals: {} })
      Object.assign(p.resources, { wood: 0, clay: 0, reed: 0, stone: 0, food: 10, grain: 0, vegetable: 0, sheep: 0, boar: 0, cattle: 0 })
    }
    state.actionSpaces.find(a => a.id === 'forest')!.resources.wood = 4
    configure(state, state.players[0]!)
  } })
  sessions.push(s)
  return s
}

const promptSources = (r: SessionResponse): Array<string | undefined> => {
  if (r.interaction.stateId !== 'wait') return []
  if (r.interaction.request.kind === 'select-trigger') return r.interaction.request.options.map(o => o.sourceCard ?? o.value)
  return [r.interaction.sourceCard]
}

const skip = (s: GameSession, r: SessionResponse) => {
  expect(r.interaction.stateId === 'wait' && r.interaction.request.kind).toBe('choice')
  return s.resolveChoice(0, '__skip__')
}

const playLessonsOccupation = (s: GameSession, occupation: string) => {
  let r = s.takeAction(0, 'lessons')
  for (let i = 0; i < 3 && r.ok && r.interaction.stateId === 'wait'; i++) {
    const options = r.interaction.request.kind === 'choice' ? r.interaction.request.options : []
    if (!options.some(o => o.value === occupation)) break
    r = s.resolveChoice(0, occupation)
  }
  return r
}

describe('printed "immediately after" reactions settle before the after window', () => {
  it('A023_StoneCompany asks alone after a Quarry, then A082_WorkCertificate follows', () => {
    const s = setup(2, (state, owner) => {
      owner.minorPlayed = ['A023_StoneCompany', WORK_CERTIFICATE]
      owner.minorHand = ['E047_SyrupTap']
      owner.occupationPlayed = ['A087_Conservator', 'A088_HedgeKeeper', 'B097_Scholar']
      owner.resources.wood = 1
      revealRoundSpaces(state, 'eastern-quarry')
      state.actionSpaces.find(a => a.id === 'eastern-quarry')!.resources.stone = 1
    })
    const first = s.takeAction(0, 'eastern-quarry')
    expect(first.ok).toBe(true)
    expect(promptSources(first)).toEqual(['A023_StoneCompany'])
    expect(promptSources(skip(s, first))).toEqual([WORK_CERTIFICATE])
  })

  it('A023_StoneCompany cannot wait for wood from A082_WorkCertificate', () => {
    const s = setup(2, (state, owner) => {
      owner.minorPlayed = ['A023_StoneCompany', WORK_CERTIFICATE]
      owner.minorHand = ['E047_SyrupTap']
      owner.occupationPlayed = ['A087_Conservator', 'A088_HedgeKeeper', 'B097_Scholar']
      revealRoundSpaces(state, 'eastern-quarry')
      state.actionSpaces.find(a => a.id === 'eastern-quarry')!.resources.stone = 1
    })
    expect(promptSources(s.takeAction(0, 'eastern-quarry'))).toEqual([WORK_CERTIFICATE])
  })

  it('A023_StoneCompany stays silent on the Forest, where only A082_WorkCertificate asks', () => {
    const s = setup(2, (state, owner) => {
      owner.minorPlayed = ['A023_StoneCompany', WORK_CERTIFICATE]
      state.actionSpaces.find(a => a.id === 'clay-pit')!.resources.clay = 4
    })
    expect(promptSources(s.takeAction(0, 'forest'))).toEqual([WORK_CERTIFICATE])
  })

  it('A129_Swagman asks alone after Grain Seeds, before A082_WorkCertificate can add wood', () => {
    const s = setup(3, (_state, owner) => {
      owner.occupationPlayed = ['A129_Swagman']
      owner.minorPlayed = [WORK_CERTIFICATE]
      Object.assign(owner.resources, { wood: 4, reed: 2 })
    })
    const first = s.takeAction(0, 'grain-seeds')
    expect(first.ok).toBe(true)
    expect(promptSources(first)).toEqual(['A129_Swagman'])
    expect(first.state.players[0]!.resources.wood).toBe(4)
    expect(promptSources(skip(s, first))).toEqual([WORK_CERTIFICATE])
  })

  it('A129_Swagman stays silent on Day Laborer', () => {
    const s = setup(3, (_state, owner) => {
      owner.occupationPlayed = ['A129_Swagman']
      owner.minorPlayed = [WORK_CERTIFICATE]
    })
    expect(promptSources(s.takeAction(0, 'day-laborer'))).toEqual([WORK_CERTIFICATE])
  })

  it('A168_AnimalTeacher asks alone after Lessons, then A082_WorkCertificate follows', () => {
    const s = setup(4, (_state, owner) => {
      owner.occupationPlayed = ['A168_AnimalTeacher']
      owner.minorPlayed = [WORK_CERTIFICATE]
      owner.occupationHand = ['A125_Priest']
    })
    const first = playLessonsOccupation(s, 'A125_Priest')
    expect(first.ok).toBe(true)
    expect(promptSources(first)).toEqual(['A168_AnimalTeacher'])
    expect(promptSources(skip(s, first))).toEqual([WORK_CERTIFICATE])
  })

  it('A168_AnimalTeacher stays silent on Day Laborer', () => {
    const s = setup(4, (_state, owner) => {
      owner.occupationPlayed = ['A168_AnimalTeacher']
      owner.minorPlayed = [WORK_CERTIFICATE]
    })
    expect(promptSources(s.takeAction(0, 'day-laborer'))).toEqual([WORK_CERTIFICATE])
  })
})
