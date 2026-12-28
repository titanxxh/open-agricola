import { describe, expect, it, afterEach } from 'vitest'
import { autoAdvanceRoundEnd } from './_helpers/round-end'
import { GameSession, type SessionResponse } from '../game/authoritative-session'
import { markAllWorkersUsed, setWorkersAtHome } from '../../shared/domain/player'
import { stabilizeRandomHands } from './_helpers/stabilize-random-hands'

import '../../shared/cards/B/B113_PatchCaregiver'
import assert from 'node:assert/strict'
import { getLogicalFields } from '../../shared/cards/helpers/card-field'
import { assertRejectedUnchanged } from './_helpers/negative-rule-audit'
import * as audit26Patch from './_helpers/audit/ae-negative-26-patch'

const CARD_ID = 'B113_PatchCaregiver'
const FILLER = '__test_placeholder__'
const VIRTUAL_COL = 2113
type Crop = 'grain' | 'vegetable' | 'wood' | 'stone'

const setup = ({
  food = 3, played = false, crop, round = 5,
}: { food?: number; played?: boolean; crop?: Crop; round?: number } = {}) => {
  const session = new GameSession(5513 + round, undefined, { playerCount: 2 })
  stabilizeRandomHands(session.state.players)
  const state = session.getState().state
  state.currentPlayerIndex = 0
  state.round = round
  state.roundPhase = 'work'
  state.roundActionOrder = state.roundActionOrder.map(() => null)
  state.roundActionOrder[0] = 'grain-utilization'
  state.players.forEach((player) => {
    setWorkersAtHome(state, player, 2)
    player.minorHand = [FILLER]
    player.occupationHand = [FILLER]
    player.resources.food = 20
  })
  const owner = state.players[0]!
  owner.occupationHand = played ? [FILLER] : [CARD_ID]
  owner.occupationPlayed = played ? [CARD_ID] : []
  owner.resources = {
    ...owner.resources,
    wood: 0, clay: 0, reed: 0, stone: 0, food, grain: 0, vegetable: 0,
  }
  if (crop) owner.resources[crop] = 1
  owner.fields = []
  session.loadState(state)
  return session
}

const play = (session: GameSession) => {
  const response = session.takeAction(0, 'lessons')
  expect(response.ok, response.error).toBe(true)
  if (!response.state.players[0]!.occupationHand.includes(CARD_ID)) return response
  expect(response.interaction.stateId).toBe('wait')
  if (response.interaction.stateId !== 'wait') return response
  const option = response.interaction.request.options?.find((candidate) => candidate.value === CARD_ID)
  expect(option).toBeDefined()
  return session.resolveChoice(response.interaction.playerIndex, option!.value)
}

const choosePurchase = (session: GameSession, response: SessionResponse, resource: 'grain' | 'vegetable') => {
  expect(response.interaction.stateId).toBe('wait')
  if (response.interaction.stateId !== 'wait') return response
  const nonSkip = response.interaction.request.options?.filter((option) => option.value !== '__skip__') ?? []
  const option = nonSkip.find((candidate) => candidate.effectPreview?.resourcesGained?.[resource] === 1)
    ?? nonSkip[resource === 'grain' ? 0 : 1]
  expect(option).toBeDefined()
  return session.resolveChoice(response.interaction.playerIndex, option!.value)
}

const sow = (session: GameSession, crop: Crop) => {
  const pending = session.takeAction(0, 'grain-utilization')
  expect(pending.ok, pending.error).toBe(true)
  expect(pending.interaction).toMatchObject({
    stateId: 'wait', request: { kind: 'farm-select', farm: { farmType: 'sow' } },
  })
  if (pending.interaction.stateId === 'wait' && pending.interaction.request.farm.farmType === 'sow') {
    const field = pending.interaction.request.farm.selectableFields.find(
      (candidate) => candidate.tile.row === -1 && candidate.tile.col === VIRTUAL_COL,
    )
    expect(field?.allowedCrops).toContain(crop)
  }
  return session.commitSelectionChoice(0, {
    crops: [{ row: -1, col: VIRTUAL_COL, crop }],
  })
}

const cardStacks = (response: SessionResponse) =>
  response.state.players[0]!.cardStates[CARD_ID]?.extraData?.cardFieldStacks

describe('B113 Patch Caregiver parity', () => {
  for (const [scenario, food, resource] of [
    ['S1', 1, 'grain'],
    ['S2', 3, 'vegetable'],
  ] as const) {
    it(`B113 ${scenario}: on play pays ${food} food for one ${resource}`, () => {
      const session = setup({ food })

      const response = choosePurchase(session, play(session), resource)

      expect(response.ok, response.error).toBe(true)
      expect(response.state.players[0]!.occupationPlayed).toContain(CARD_ID)
      expect(response.state.players[0]!.resources.food).toBe(0)
      expect(response.state.players[0]!.resources[resource]).toBe(1)
    })
  }

  it('B113 S3: declining the on-play purchase keeps all food and gains no crop', () => {
    const session = setup({ food: 3 })
    const played = play(session)
    expect(played.interaction.stateId).toBe('wait')
    if (played.interaction.stateId !== 'wait') return

    const response = session.resolveChoice(played.interaction.playerIndex, '__skip__')

    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.occupationPlayed).toContain(CARD_ID)
    expect(response.state.players[0]!.resources).toMatchObject({ food: 3, grain: 0, vegetable: 0 })
  })

  it('B113 S4: without food OA skips the Patch Caregiver card prompt', () => {
    const session = setup({ food: 0 })
    const response = play(session)

    expect(response.ok, response.error).toBe(true)
    expect(response.interaction).toMatchObject({
      stateId: 'wait',
      request: { kind: 'confirm-next-player' },
    })
    expect(response.state.players[0]!.occupationPlayed).toContain(CARD_ID)
    expect(response.state.players[0]!.resources).toMatchObject({ food: 0, grain: 0, vegetable: 0 })
  })

  for (const [scenario, crop, expected] of [
    ['S5', 'grain', 3],
    ['S6', 'vegetable', 2],
  ] as const) {
    it(`B113 ${scenario}: its card field accepts ${crop} and receives ${expected} counters`, () => {
      const session = setup({ played: true, crop, food: 20, round: 14 })

      const response = sow(session, crop)

      expect(response.ok, response.error).toBe(true)
      expect(response.state.players[0]!.resources[crop]).toBe(0)
      expect(cardStacks(response)).toEqual([{ crop, remaining: expected }])

      if (crop === 'grain') {
        const state = session.getState().state
        state.players.forEach((player) => {
          markAllWorkersUsed(state, player)
          player.resources.food = 20
        })
        session.loadState(state)
        const harvested = session.performRoundEnd()
        const after = harvested.state.players[0]!
        expect(after.resources.grain).toBe(1)
        expect(after.cardStates[CARD_ID]?.extraData?.cardFieldStacks)
          .toEqual([{ crop: 'grain', remaining: 2 }])
      }
    })
  }
})

describe('ae-negative-26-patch', () => {
  const { CARD, sessions, save, ok, finish, make, lesson, purchase, field, sowMenu, nextRound } = audit26Patch
  afterEach(()=>sessions.splice(0).forEach(s=>s.dispose()))
  it('B113 N1 actual first Lessons optional crop buys exactly one grain for one food or vegetable for three food',()=>{for(const crop of['grain','vegetable']as const){const s=make(),a=lesson(s),r=purchase(s,a.chosen,crop);assert.equal(r.state.players[0]!.resources.food,crop==='grain'?99:97);assert.equal(r.state.players[0]!.resources[crop],2);assert.equal(r.state.players[0]!.resources[crop==='grain'?'vegetable':'grain'],1);assert.equal(field(r).stacks.length,0);assert.equal(r.state.players[1]!.resources.grain,0);save(`B113-N1-${crop}`,{a,r})}})
  it('B113 N2 decline or zero food preserves all supplies while card remains a usable empty field',()=>{for(const food of[0,100]){const s=make(food),a=lesson(s),r=finish(s,a.chosen,false);assert.equal(r.state.players[0]!.resources.food,food);assert.equal(r.state.players[0]!.resources.grain,1);assert.equal(r.state.players[0]!.resources.vegetable,1);assert.equal(field(r).stacks.length,0);save(`B113-N2-${food}`,{a,r})}})
  it('B113 N3 whole occupation and crop purchase undo removes logical field and restores food hand and purchased crop',()=>{const s=make(),a=lesson(s),r=purchase(s,a.chosen,'vegetable'),undone=ok(s.undoAction());assert.equal(undone.state.players[0]!.resources.food,100);assert.equal(undone.state.players[0]!.resources.vegetable,1);assert.ok(undone.state.players[0]!.occupationHand.includes(CARD));assert.ok(!getLogicalFields(undone.state.players[0]!).some(f=>f.id===`card:${CARD}`));const second=lesson(s),retry=purchase(s,second.chosen,'grain');assert.equal(retry.state.players[0]!.resources.grain,2);save('B113-N3',{a,r,undone,second,retry})})
  it('B113 N4 actual later sow targets the card field for ordinary grain or vegetable and undo restores its empty slot',()=>{for(const crop of['grain','vegetable']as const){const s=make(),a=lesson(s),played=finish(s,a.chosen,false);nextRound(s);const pending=sowMenu(s),tile=field(pending).slots[0]!.tile,wrong=assertRejectedUnchanged(s,()=>s.commitSelectionChoice(1,{crops:[{...tile,crop}]})),r=finish(s,ok(s.commitSelectionChoice(0,{crops:[{...tile,crop}]})),false);assert.deepEqual(field(r).stacks,[{kind:crop,remaining:crop==='grain'?3:2}]);assert.equal(r.state.players[0]!.resources[crop],0);const undone=ok(s.undoAction());assert.equal(field(undone).stacks.length,0);assert.equal(undone.state.players[0]!.resources[crop],1);save(`B113-N4-${crop}`,{a,played,pending,wrong,r,undone})}})
})

describe('B113_PatchCaregiver card field takes only crops an ordinary field takes (S7, S8)', () => {
  const CARD = 'B113_PatchCaregiver'
  const sessions: GameSession[] = []
  afterEach(() => sessions.splice(0).forEach(s => s.dispose()))
  const prepare = (configure: (owner: GameSession['state']['players'][number]) => void, round = 5) => {
    const session = new GameSession(7100 + round, undefined, { playerCount: 3 })
    sessions.push(session)
    const state = session.getState().state
    stabilizeRandomHands(state.players)
    state.currentPlayerIndex = 0
    state.round = round
    state.roundPhase = 'work'
    state.roundActionOrder = ['grain-utilization', ...state.roundActionOrder.filter(id => id !== 'grain-utilization')]
    state.actionSpaces.forEach(space => { space.takenBy = [] })
    state.players.forEach((player, index) => {
      if (round === 4) markAllWorkersUsed(state, player)
      else setWorkersAtHome(state, player, index === 0 ? 2 : 0)
      player.minorHand = ['__test_placeholder__']
      player.occupationHand = ['__test_placeholder__']
      player.minorPlayed = []
      player.occupationPlayed = []
      player.cardStates = {}
      player.fields = []
      Object.assign(player.resources, { food: 20, grain: 0, vegetable: 0, wood: 0, stone: 0 })
    })
    const owner = state.players[0]!
    owner.occupationPlayed = [CARD]
    configure(owner)
    session.loadState(state)
    return session
  }
  const cardSlot = (response: SessionResponse) => {
    if (response.interaction.stateId !== 'wait' || response.interaction.request.kind !== 'farm-select') return undefined
    const farm = response.interaction.request.farm
    return farm.farmType === 'sow' ? farm.selectableFields.find(f => f.tile.row === -1 && f.tile.col === 2113) : undefined
  }

  it.each(['wood', 'stone'] as const)('a plain Sow does not plant %s on the card', crop => {
    const session = prepare(owner => { owner.resources[crop] = 1 })
    const response = session.takeAction(0, 'grain-utilization')
    expect(cardSlot(response)?.allowedCrops ?? []).not.toContain(crop)
    const planted = session.commitSelectionChoice(0, { crops: [{ row: -1, col: 2113, crop }] })
    expect(planted.ok).toBe(false)
    expect(session.state.players[0]!.resources[crop]).toBe(1)
    expect(session.state.players[0]!.cardStates[CARD]?.extraData?.cardFieldStacks ?? [null]).toEqual([null])
  })

  it('G116_VineyardLabor lets the card take wood like an ordinary field', () => {
    const session = prepare(owner => { owner.occupationPlayed.push('G116_VineyardLabor'); owner.resources.wood = 1 })
    let response = session.takeAction(0, 'grain-utilization')
    for (let i = 0; i < 4 && response.ok && !cardSlot(response) && response.interaction.stateId === 'wait' && response.interaction.request.kind === 'choice'; i++) {
      const option = response.interaction.request.options.find(o => o.labelKey === 'actions.sow.name') ?? response.interaction.request.options.find(o => !o.value.startsWith('__'))
      if (!option) break
      response = session.resolveChoice(0, option.value)
    }
    expect(cardSlot(response)?.allowedCrops).toContain('wood')
    const planted = session.commitSelectionChoice(0, { crops: [{ row: -1, col: 2113, crop: 'wood' }] })
    expect(planted.ok, planted.ok ? '' : planted.error).toBe(true)
    expect(planted.state.players[0]!.cardStates[CARD]?.extraData?.cardFieldStacks).toEqual([{ crop: 'wood', remaining: 3 }])
  })

  it.each([['wood', 3], ['stone', 2]] as const)('%s already on the card from an old save is still harvested', (crop, remaining) => {
    const session = prepare(owner => { owner.cardStates[CARD] = { extraData: { cardFieldStacks: [{ crop, remaining }] } } }, 4)
    const response = autoAdvanceRoundEnd(session)
    expect(response.ok, response.ok ? '' : response.error).toBe(true)
    expect(response.state.players[0]!.resources[crop]).toBe(1)
    expect(response.state.players[0]!.cardStates[CARD]?.extraData?.cardFieldStacks).toEqual([{ crop, remaining: remaining - 1 }])
  })
})
