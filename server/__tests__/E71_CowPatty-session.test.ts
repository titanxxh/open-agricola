import { describe, expect, it, afterEach } from 'vitest'
import { GameSession, type SessionResponse } from '../game/authoritative-session'
import type { FarmTilePosition } from '../../shared/contract/types'
import { setWorkersAtHome } from '../../shared/domain/player'
import { stabilizeRandomHands } from './_helpers/stabilize-random-hands'

import '../../shared/cards/E/E071_CowPatty'
import assert from 'node:assert/strict'
import { assertRejectedUnchanged } from './_helpers/negative-rule-audit'
import * as audit41Harvest from './_helpers/audit/ae-negative-41-harvest'
import { createWorkSession, revealRoundSpaces } from './_helpers/session-fixtures'
import { getAssignedAnimalsByType } from '../../shared/domain/animals'

const CARD_ID = 'E071_CowPatty'
const FILLER = '__test_placeholder__'

type Crop = 'grain' | 'vegetable'
type FieldSpec = { row: number; col: number }

const PASTURE = {
  id: 'cow-patty-pasture',
  size: 1,
  tiles: [{ row: 1, col: 2 }],
  stables: 0,
  animalType: null,
  animalCount: 0,
} as const

const setup = ({
  played = false, cattleOnFarm = true, cattleInReserve = 0, grain = 0, vegetable = 0,
  fields = [], pasture = true,
}: {
  played?: boolean
  cattleOnFarm?: boolean
  cattleInReserve?: number
  grain?: number
  vegetable?: number
  fields?: FieldSpec[]
  pasture?: boolean
} = {}) => {
  const session = new GameSession(7071, undefined, { playerCount: 2 })
  stabilizeRandomHands(session.state.players)
  const state = session.getState().state
  state.currentPlayerIndex = 0
  state.round = 14
  state.roundPhase = 'work'
  state.availableMajorImprovements = []
  state.actionSpaces.forEach((space) => { space.takenBy = [] })
  state.players.forEach((player, index) => {
    player.minorHand = [FILLER]
    player.occupationHand = [FILLER]
    player.minorPlayed = []
    player.occupationPlayed = []
    player.improvements = []
    player.cardStates = {}
    player.fields = []
    player.pastures = []
    player.houseAnimals = {};
    player.stableAnimals = {}
    Object.assign(player.resources, {
      wood: 0, clay: 0, reed: 0, stone: 0, food: 20,
      grain: 0, vegetable: 0, sheep: 0, boar: 0, cattle: 0, begging: 0,
    })
    setWorkersAtHome(state, player, index === 0 ? 2 : 0)
  })
  const owner = state.players[0]!
  owner.minorHand = played ? [FILLER] : [CARD_ID]
  owner.minorPlayed = played ? [CARD_ID] : []
  owner.resources.grain = grain
  owner.resources.vegetable = vegetable
  owner.resources.cattle = cattleInReserve
  owner.fields = fields.map(({ row, col }) => ({ row, col, stacks: [] }))
  owner.pastures = pasture ? [{ ...PASTURE, tiles: [...PASTURE.tiles] }] : []
  if (cattleOnFarm) {
    owner.houseAnimals = Object.fromEntries(owner.roomTiles.slice(0, 1).map(tile => [`${tile.row}-${tile.col}`, 'cattle']));
  }
  session.loadState(state)
  return session
}

const options = (response: SessionResponse) => response.interaction.stateId === 'wait'
  ? response.interaction.request.options ?? []
  : []

const enterMinor = (session: GameSession) => {
  let response = session.takeAction(0, 'major-improvement')
  if (response.interaction.stateId !== 'wait') return response
  if (!options(response).some((option) => option.value === CARD_ID)) {
    const branch = options(response).find((option) => option.value.startsWith('action-improvement-'))
    if (branch) response = session.resolveChoice(response.interaction.playerIndex, branch.value)
  }
  return response
}

const play = (session: GameSession) => {
  let response = enterMinor(session)
  if (!response.state.players[0]!.minorHand.includes(CARD_ID)) return response
  if (response.interaction.stateId !== 'wait') return response
  const card = options(response).find((option) => option.value === CARD_ID)
  if (card) response = session.resolveChoice(response.interaction.playerIndex, card.value)
  return response
}

const offered = (response: SessionResponse) => response.interaction.stateId === 'wait'
  && options(response).some((option) => option.value === CARD_ID)

const sow = (session: GameSession, crops: Array<FieldSpec & { crop: Crop }>) => {
  const action = session.takeAction(0, 'grain-utilization')
  expect(action.ok, action.error).toBe(true)
  return session.commitSelectionChoice(0, { crops })
}

const cowPattyPrompted = (response: SessionResponse) => response.interaction.stateId === 'wait'
  && response.interaction.promptParams?.triggerCardId === CARD_ID

const acceptCowPatty = (_session: GameSession, response: SessionResponse) => {
  expect(cowPattyPrompted(response), JSON.stringify(response.interaction)).toBe(true)
  if (response.interaction.stateId !== 'wait') throw new Error('expected Cow Patty bonus selection')
  expect(response.interaction.request.selection?.kind).toBe('farm-position')
  expect(response.state.players[0]!.fields.every((field) => field.stacks.length === 0)).toBe(true)
  return response
}

const select = (session: GameSession, positions: FarmTilePosition[]) =>
  session.commitSelectionChoice(0, { positions })

const cropCount = (response: SessionResponse, crop: Crop, row: number, col: number) =>
  response.state.players[0]!.fields.find((field) => field.row === row && field.col === col)
    ?.stacks.find((stack) => stack.kind === crop)?.remaining ?? 0

describe('E071 Cow Patty parity', () => {
  it('E071 S1: one cattle on the farm allows Cow Patty to be played for no resources', () => {
    const response = play(setup({ pasture: false }))

    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.minorPlayed).toContain(CARD_ID)
    expect(Object.values(response.state.players[0]!.houseAnimals).length).toBe(1)
  })

  it('E071 S2: without cattle Cow Patty remains unavailable', () => {
    const response = enterMinor(setup({ cattleOnFarm: false, pasture: false }))

    expect(offered(response)).toBe(false)
    expect(response.state.players[0]!.minorHand).toContain(CARD_ID)
  })

  it('E071 S3: cattle in the reserve does not satisfy Cow Patty prerequisite', () => {
    const response = enterMinor(setup({
      cattleOnFarm: false, cattleInReserve: 1, pasture: false,
    }))

    expect(offered(response)).toBe(false)
    expect(response.state.players[0]!.minorHand).toContain(CARD_ID)
    expect(response.state.players[0]!.resources.cattle).toBe(1)
  })

  it('E071 S4: accepting after sowing grain beside a pasture adds one grain', () => {
    const session = setup({ played: true, grain: 1, fields: [{ row: 1, col: 3 }] })

    acceptCowPatty(session, sow(session, [
      { row: 1, col: 3, crop: 'grain' },
    ]))
    const response = select(session, [{ row: 1, col: 3 }])

    expect(response.ok, response.error).toBe(true)
    expect(cropCount(response, 'grain', 1, 3)).toBe(4)
  })

  it('E071 S5: accepting after sowing vegetables beside a pasture adds one vegetable', () => {
    const session = setup({ played: true, vegetable: 1, fields: [{ row: 1, col: 3 }] })

    acceptCowPatty(session, sow(session, [
      { row: 1, col: 3, crop: 'vegetable' },
    ]))
    const response = select(session, [{ row: 1, col: 3 }])

    expect(response.ok, response.error).toBe(true)
    expect(cropCount(response, 'vegetable', 1, 3)).toBe(3)
  })

  it('E071 S6: declining Cow Patty leaves the normal sow count', () => {
    const session = setup({ played: true, grain: 1, fields: [{ row: 1, col: 3 }] })
    let response = sow(session, [{ row: 1, col: 3, crop: 'grain' }])

    expect(cowPattyPrompted(response)).toBe(true)
    response = select(session, [])

    expect(response.ok, response.error).toBe(true)
    expect(cropCount(response, 'grain', 1, 3)).toBe(3)
  })

  it('E071 S7: sowing in a field not adjacent to a pasture offers no Cow Patty bonus', () => {
    const session = setup({ played: true, grain: 1, fields: [{ row: 0, col: 4 }] })

    const response = sow(session, [{ row: 0, col: 4, crop: 'grain' }])

    expect(cowPattyPrompted(response)).toBe(false)
    expect(cropCount(response, 'grain', 0, 4)).toBe(3)
  })

  it('E071 S8: when only one of two sown fields borders a pasture only that field is eligible', () => {
    const session = setup({
      played: true, grain: 2, fields: [{ row: 1, col: 3 }, { row: 0, col: 4 }],
    })

    let response = acceptCowPatty(session, sow(session, [
      { row: 1, col: 3, crop: 'grain' }, { row: 0, col: 4, crop: 'grain' },
    ]))
    expect(response.interaction.stateId === 'wait'
      ? response.interaction.request.selection?.selectablePositions
      : undefined).toEqual([{ row: 1, col: 3 }])
    response = select(session, [{ row: 1, col: 3 }])

    expect(response.ok, response.error).toBe(true)
    expect(cropCount(response, 'grain', 1, 3)).toBe(4)
    expect(cropCount(response, 'grain', 0, 4)).toBe(3)
  })

  it.each([true, false])('E071 S9: can grow all or a subset of eligible fields (%s)', (all) => {
    const session = setup({
      played: true, grain: 1, vegetable: 1, fields: [{ row: 1, col: 1 }, { row: 1, col: 3 }],
    })
    const pending = acceptCowPatty(session, sow(session, [
      { row: 1, col: 1, crop: 'grain' }, { row: 1, col: 3, crop: 'vegetable' },
    ]))
    const before = JSON.stringify(pending.state)
    const rejected = select(session, [{ row: 1, col: 1 }, { row: 1, col: 1 }])
    expect(rejected.ok).toBe(false)
    expect(JSON.stringify(rejected.state)).toBe(before)

    const response = select(session, all ? [{ row: 1, col: 1 }, { row: 1, col: 3 }] : [{ row: 1, col: 3 }])

    expect(response.ok, response.error).toBe(true)
    expect(cropCount(response, 'grain', 1, 1)).toBe(all ? 4 : 3)
    expect(cropCount(response, 'vegetable', 1, 3)).toBe(3)
    const undone = session.undoStep(0)
    expect(undone.ok, undone.error).toBe(true)
    expect(cowPattyPrompted(undone)).toBe(true)
    expect(cropCount(undone, 'grain', 1, 1)).toBe(0)
    expect(cropCount(undone, 'vegetable', 1, 3)).toBe(0)
  })

  it('E071 S10: Cow Patty contributes its printed one point at scoring', () => {
    const response = setup({ played: true, pasture: false }).getState()

    expect(response.scores[0]!.categories.find((category) => category.key === 'cards')?.entries)
      .toContainEqual(expect.objectContaining({ cardId: CARD_ID, score: 1 }))
  })
})

describe('ae-negative-41-harvest', () => {
  const { sessions, ok, save, setup, finish, play, next, sow, source, cowFarm } = audit41Harvest
  afterEach(() => sessions.splice(0).forEach(s => s.dispose()))
  it('E071 N1 real cattle prerequisite purchase offers only freshly sown adjacent fields and rejects old field before legal two field bonus',()=>{
   const s=setup('E071_CowPatty',st=>{cowFarm(st);Object.assign(st.players[0]!.resources,{grain:1,vegetable:1})},false,5),bought=play(s,'E071_CowPatty');next(s,bought);next(s,finish(s,ok(s.takeAction(1,'reed-bank'))));const p=sow(s,ok(s.takeAction(0,'grain-utilization')),[{row:0,col:1,crop:'grain'},{row:1,col:1,crop:'vegetable'}]),q=source(s,p,'E071_CowPatty','selection'),bad=assertRejectedUnchanged(s,()=>s.commitSelectionChoice(0,{positions:[{row:0,col:3}]})),r=finish(s,ok(s.commitSelectionChoice(0,{positions:[{row:0,col:1},{row:1,col:1}]})));assert.equal(r.state.players[0]!.fields[0]!.stacks[0]!.remaining,4);assert.equal(r.state.players[0]!.fields[1]!.stacks[0]!.remaining,3);assert.equal(r.state.players[0]!.fields[6]!.stacks[0]!.remaining,2);assert.equal(r.state.players[0]!.resources.grain,0);assert.equal(r.state.players[0]!.resources.vegetable,0);save('E071-N1',{bought,p,q,bad,r})
  })
  it('E071 N2 diagonal field held card and decline cannot add a bonus to a freshly paid seed',()=>{
   for(const mode of ['diagonal','hand','decline']){const s=setup('E071_CowPatty',st=>{cowFarm(st,mode!=='diagonal');st.players[0]!.resources.grain=1},mode!=='hand',5),tile=mode==='diagonal'?{row:1,col:1}:{row:0,col:1},r=finish(s,sow(s,ok(s.takeAction(0,'grain-utilization')),[{...tile,crop:'grain'}]),false,mode==='decline'?undefined:'E071_CowPatty');assert.equal(r.state.players[0]!.fields[0]!.stacks[0]!.remaining,3);assert.equal(r.state.players[0]!.resources.grain,0);save(`E071-N2-${mode}`,r)}
  })
  it('E071 N3 an already played card still adds one adjacent crop when no cattle remain because cattle is a purchase prerequisite',()=>{
   const s=setup('E071_CowPatty',st=>{cowFarm(st,true,0);st.players[0]!.resources.grain=1},true,5),p=sow(s,ok(s.takeAction(0,'grain-utilization')),[{row:0,col:1,crop:'grain'}]),q=source(s,p,'E071_CowPatty','selection'),r=finish(s,ok(s.commitSelectionChoice(0,{positions:[{row:0,col:1}]})));assert.equal(r.state.players[0]!.resources.cattle,0);assert.equal(r.state.players[0]!.fields[0]!.stacks[0]!.remaining,4);save('E071-N3',{p,q,r})
  })
})

describe('E071 Cow Patty counts cattle held on cards', () => {
  const sessions: GameSession[] = []
  afterEach(() => sessions.splice(0).forEach((session) => session.dispose()))

  const marketSession = () => {
    const session = createWorkSession({
      seed: 9112,
      configure: (state) => {
        state.round = 12
        state.currentPlayerIndex = 0
        revealRoundSpaces(state, 'cattle-market')
        state.players.forEach((player, index) => {
          setWorkersAtHome(state, player, index === 0 ? 2 : 0)
          player.minorHand = [FILLER]
          player.occupationHand = [FILLER]
          player.minorPlayed = []
          player.occupationPlayed = []
          player.improvements = []
          player.cardStates = {}
          player.fields = []
          player.pastures = []
          player.fenceSegments = []
          player.stableTiles = []
          player.stableAnimals = {}
          player.houseAnimals = {}
          Object.assign(player.resources, {
            wood: 0, clay: 0, reed: 0, stone: 0, food: 10,
            grain: 0, vegetable: 0, sheep: 0, boar: 0, cattle: 0, begging: 0,
          })
        })
        const owner = state.players[0]!
        owner.minorHand = [CARD_ID]
        owner.minorPlayed = ['E011_PettingZoo']
        owner.pastures = [{ id: 'p1', size: 1, tiles: [{ row: 1, col: 1 }], stables: 0, animalType: null, animalCount: 0 }]
        owner.fenceSegments = ['H-1-1', 'H-2-1', 'V-1-1', 'V-1-2']
          .map((edge) => ({ edge, type: 'fence', source: { kind: 'own', ownerPlayerId: owner.id } })) as typeof owner.fenceSegments
        state.actionSpaces.find((space) => space.id === 'cattle-market')!.resources.cattle = 1
      },
    })
    sessions.push(session)
    return session
  }

  const placeCattle = (session: GameSession, zone: { id: string; zoneType: string }) => {
    let response = session.takeAction(0, 'cattle-market')
    expect(response.interaction.stateId === 'wait' && response.interaction.request.kind).toBe('animal-reorg')
    response = session.resolveChoice(0, 'confirm', [
      { ...zone, animalType: 'cattle', animalCount: 1, animalCounts: { cattle: 1 } },
    ] as unknown as Record<string, unknown>)
    if (response.interaction.stateId === 'wait' && response.interaction.request.kind === 'confirm-next-player') {
      response = session.resolveChoice(0, 'confirm')
    }
    expect(response.ok, response.error).toBe(true)
    const owner = response.state.players[0]!
    expect(getAssignedAnimalsByType(owner, response.state).cattle).toBe(1)
    expect(Object.keys(owner.houseAnimals).length).toBe(zone.zoneType === 'house' ? 1 : 0)
    return response
  }

  const playAtMeetingPlace = (session: GameSession) => {
    let response = session.takeAction(0, 'meeting-place')
    for (let step = 0; step < 4 && response.ok && !offered(response); step += 1) {
      const branch = options(response).find((option) => option.value.includes('improvement'))
      if (!branch) break
      response = session.resolveChoice(0, branch.value)
    }
    return offered(response) ? session.resolveChoice(0, CARD_ID) : response
  }

  it('E071 S11: the only cattle held on Petting Zoo satisfies the prerequisite', () => {
    const session = marketSession()
    placeCattle(session, { id: 'card:E011_PettingZoo', zoneType: 'card' })

    const response = playAtMeetingPlace(session)

    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.minorPlayed).toContain(CARD_ID)
  })

  it('E071 S12: the same cattle in the house also satisfies the prerequisite', () => {
    const session = marketSession()
    placeCattle(session, { id: 'house:2-0', zoneType: 'house' })

    const response = playAtMeetingPlace(session)

    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.minorPlayed).toContain(CARD_ID)
  })
})
