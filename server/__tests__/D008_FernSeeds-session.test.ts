import { describe, expect, it, afterEach } from 'vitest'
import { GameSession, type SessionResponse } from '../game/authoritative-session'
import { setWorkersAtHome } from '../../shared/domain/player'
import { stabilizeRandomHands } from './_helpers/stabilize-random-hands'

import '../../shared/cards/D/D008_FernSeeds'
import '../../shared/cards/D/D075_WoodField'
import assert from 'node:assert/strict'
import { assertRejectedUnchanged } from './_helpers/negative-rule-audit'
import { createWorkSession } from './_helpers/session-fixtures'
import '../../shared/cards/G/G142_ManureShoveler'
import * as audit25Crop from './_helpers/audit/ae-negative-25-crop'

const CARD_ID = 'D008_FernSeeds'

const setup = ({ empty = 1, planted = 2, woodField = false } = {}) => {
  const session = new GameSession(8, undefined, { playerCount: 2 })
  stabilizeRandomHands(session.state.players)
  const state = session.getState().state
  state.currentPlayerIndex = 0
  state.round = 5
  state.roundPhase = 'work'
  const player = state.players[0]!
  setWorkersAtHome(state, player, 2)
  player.minorHand = [CARD_ID]
  player.occupationHand = ['__test_placeholder__']
  player.resources.food = 0
  player.resources.grain = 0
  player.fields = [
    ...Array.from({ length: empty }, (_, col) => ({ row: 0, col, stacks: [] })),
    ...Array.from({ length: planted }, (_, col) => ({
      row: 1,
      col,
      stacks: [{ kind: col % 2 === 0 ? 'grain' as const : 'vegetable' as const, remaining: 1 }],
    })),
  ]
  if (woodField) player.minorPlayed = [...player.minorPlayed, 'D075_WoodField']
  state.players[1]!.minorHand = ['__test_placeholder__']
  state.players[1]!.occupationHand = ['__test_placeholder__']
  session.loadState(state)
  return session
}

const enterImprovementChoice = (session: GameSession) => {
  let response = session.takeAction(0, 'major-improvement')
  if (response.interaction.stateId !== 'wait') return response
  const option = response.interaction.request.options?.find((candidate) =>
    candidate.value.startsWith('action-improvement-'))
  if (option) response = session.resolveChoice(0, option.value)
  return response
}

const playFernSeeds = (session: GameSession): SessionResponse => {
  let response = enterImprovementChoice(session)
  if (!response.state.players[0]!.minorHand.includes(CARD_ID)) return response
  if (response.interaction.stateId !== 'wait') return response
  const option = response.interaction.request.options?.find((candidate) => candidate.value === CARD_ID)
  expect(option).toBeDefined()
  if (option) response = session.resolveChoice(0, option.value)
  return response
}

const cardIsOffered = (session: GameSession) => {
  const response = enterImprovementChoice(session)
  if (!response.state.players[0]!.minorHand.includes(CARD_ID)) return true
  return response.interaction.stateId === 'wait'
    && (response.interaction.request.options?.some((candidate) => candidate.value === CARD_ID) ?? false)
}

describe('D008 Fern Seeds parity', () => {
  it('D008 S1: one empty and two planted fields let the card gain two food and sow its grain without a prompt', () => {
    const session = setup()
    const response = playFernSeeds(session)

    expect(response.ok, response.error).toBe(true)
    expect(response.interaction.stateId === 'wait' && response.interaction.request.kind === 'farm-select').toBe(false)
    expect(response.state.players[0]!.resources).toMatchObject({ food: 2, grain: 0 })
    expect(response.state.players[0]!.fields.find((field) => field.row === 0 && field.col === 0)?.stacks)
      .toEqual([{ kind: 'grain', remaining: 3 }])
    expect(response.state.players[1]!.minorHand).toContain(CARD_ID)
  })

  it('D008 S2: no empty field keeps Fern Seeds unavailable', () => {
    expect(cardIsOffered(setup({ empty: 0, planted: 2 }))).toBe(false)
  })

  it('D008 S3: only one planted field keeps Fern Seeds unavailable', () => {
    expect(cardIsOffered(setup({ empty: 1, planted: 1 }))).toBe(false)
  })

  it('D008 S5: an empty Wood Field is not an empty field for the grain sow', () => {
    expect(cardIsOffered(setup({ empty: 0, planted: 2, woodField: true }))).toBe(false)
  })

  it('D008 S6: an empty Wood Field beside one empty field still sows the grain in that field', () => {
    const session = setup({ empty: 1, planted: 2, woodField: true })
    const response = playFernSeeds(session)

    expect(response.ok, response.error).toBe(true)
    expect(response.interaction.stateId === 'wait' && response.interaction.request.kind === 'farm-select').toBe(false)
    expect(response.state.players[0]!.fields.find((field) => field.row === 0 && field.col === 0)?.stacks)
      .toEqual([{ kind: 'grain', remaining: 3 }])
  })

  it('D008 S4: the immediate sow cannot be skipped and is limited to one field', () => {
    const session = setup({ empty: 2, planted: 2 })
    let response = playFernSeeds(session)

    expect(response.interaction.stateId).toBe('wait')
    if (response.interaction.stateId !== 'wait') return
    expect(response.interaction.request.options?.some((option) => option.value === '__skip__') ?? false).toBe(false)
    expect(response.interaction.request.farm?.farmType).toBe('sow')

    response = session.commitSelectionChoice(0, { crops: [{ row: 0, col: 1, crop: 'grain' }] })

    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.fields.filter((field) => field.stacks.length > 0)).toHaveLength(3)
  })
})

describe('ae-negative-25-crop', () => {
  const { FERN, sessions, save, ok, setup, finish, menu, FIRST, SECOND, THIRD, FOURTH, make, fern, sow, fernWithSupply } = audit25Crop
  afterEach(()=>sessions.splice(0).forEach(s=>s.dispose()))
  it('D008 N1 actual valid passing purchase gains two food and one grain then sows exactly that grain in one empty field',()=>{const s=make(FERN),a=fern(s),r=finish(s,a.chosen,false);assert.equal(r.state.players[0]!.resources.food,102);assert.equal(r.state.players[0]!.resources.grain,0);assert.deepEqual(r.state.players[0]!.fields[0]!.stacks,[{kind:'grain',remaining:3}]);assert.equal(r.state.players[0]!.fields[1]!.stacks[0]!.remaining,2);assert.ok(r.state.players[1]!.minorHand.includes(FERN));save('D008-N1',{a,r})})
  it('D008 N2 missing empty or second planted field rejects before a real free alternative',()=>{for(const mode of['empty','planted']){const s=make(FERN,mode),pending=menu(s),error=assertRejectedUnchanged(s,()=>s.resolveChoice(0,FERN)),r=finish(s,ok(s.resolveChoice(0,'B004_WoodPile')),false);assert.equal(r.state.players[0]!.resources.food,100);assert.equal(r.state.players[0]!.resources.grain,0);assert.ok(r.state.players[0]!.minorHand.includes(FERN));save(`D008-N2-${mode}`,{pending,error,r})}})
  it('D008 N3 mandatory sow rejects skip vegetable occupied and two targets before legal single grain',()=>{const s=setup(FERN,8,state=>{const p=state.players[0]!;p.fields=[{...FIRST,stacks:[]},{...SECOND,stacks:[{kind:'grain',remaining:2}]},{...THIRD,stacks:[{kind:'vegetable',remaining:2}]},{...FOURTH,stacks:[]}];p.resources.grain=2;p.resources.vegetable=1}),a=fernWithSupply(s),skip=assertRejectedUnchanged(s,()=>s.resolveChoice(0,'__skip__')),vegetable=assertRejectedUnchanged(s,()=>s.commitSelectionChoice(0,{crops:[{...FIRST,crop:'vegetable'}]})),occupied=assertRejectedUnchanged(s,()=>s.commitSelectionChoice(0,{crops:[{...SECOND,crop:'grain'}]})),two=assertRejectedUnchanged(s,()=>s.commitSelectionChoice(0,{crops:[{...FIRST,crop:'grain'},{...FOURTH,crop:'grain'}]})),r=sow(s);assert.equal(r.state.players[0]!.resources.grain,2);assert.equal(r.state.players[0]!.resources.vegetable,1);assert.deepEqual(r.state.players[0]!.fields[3]!.stacks,[]);save('D008-N3',{a,skip,vegetable,occupied,two,r})})
  it('D008 N4 whole purchase and mandatory sow undo restores original fields food grain and passing hand',()=>{const s=make(FERN),before=ok(s.getState()),a=fern(s),r=finish(s,a.chosen,false),undone=ok(s.undoAction());assert.deepEqual(undone.state.players[0]!.fields,before.state.players[0]!.fields);assert.equal(undone.state.players[0]!.resources.food,100);assert.equal(undone.state.players[0]!.resources.grain,0);assert.ok(undone.state.players[0]!.minorHand.includes(FERN));const retry=finish(s,fern(s).chosen,false);assert.equal(retry.state.players[0]!.resources.food,102);save('D008-N4',{before,a,r,undone,retry})})
})

const manureShovelerGrainAtSow = (card: string, withShoveler: boolean) => {
  const session = createWorkSession({ options: { playerCount: 3 }, configure: state => {
    state.round = 5
    const p = state.players[0]!
    p.minorHand = [card]
    p.occupationPlayed = withShoveler ? ['G142_ManureShoveler'] : []
    p.resources.sheep = 2
    p.pastures = [{ id: 'sh', animalType: 'sheep', animalCount: 2, size: 2, stables: 0, tiles: [{ row: 1, col: 3 }, { row: 1, col: 4 }] }]
    p.fields = [
      { row: 0, col: 1, stacks: [] }, { row: 0, col: 2, stacks: [] },
      { row: 0, col: 3, stacks: [{ kind: 'grain', remaining: 1 }] }, { row: 0, col: 4, stacks: [{ kind: 'grain', remaining: 1 }] },
    ]
    Object.assign(p.resources, { grain: 1, food: 10 })
  } })
  try {
    let r = session.takeAction(0, 'meeting-place')
    for (let i = 0; i < 8 && r.ok && r.interaction.stateId === 'wait' && r.interaction.request.kind !== 'farm-select'; i++) {
      const options = r.interaction.request.options ?? []
      const next = options.find(o => o.value === card) ?? options.find(o => o.value.startsWith('action-improvement-')) ?? options.find(o => !o.value.startsWith('__'))
      if (!next) break
      r = session.resolveChoice(r.interaction.playerIndex, next.value)
    }
    assert.ok(r.interaction.stateId === 'wait' && r.interaction.request.kind === 'farm-select', JSON.stringify(r.interaction))
    return r.state.players[0]!.resources.grain
  } finally {
    session.dispose()
  }
}

describe('D008_FernSeeds sow is not a Sow action', () => {
  it('gives Manure Shoveler no grain before the card sow', () => {
    assert.deepEqual([manureShovelerGrainAtSow('D008_FernSeeds', true), manureShovelerGrainAtSow('D008_FernSeeds', false)], [2, 2])
  })
})
