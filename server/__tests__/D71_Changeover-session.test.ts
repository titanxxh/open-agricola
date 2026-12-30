import { describe, expect, it, afterEach } from 'vitest'
import { GameSession, type SessionResponse } from '../game/authoritative-session'
import {
  markAllWorkersUsed,
  setActiveWorkerCount,
  setWorkersAtHome,
} from '../../shared/domain/player'
import { stabilizeRandomHands } from './_helpers/stabilize-random-hands'
import {
  resolveNonSkipChoice,
  resolveSkipChoice,
  resolveTriggerIfPresent,
} from './_helpers/trigger-select'

import '../../shared/cards/D/D071_Changeover'
import '../../shared/cards/D/D075_WoodField'
import '../../shared/cards/E/E070_CropRotationField'
import '../../shared/cards/E/E112_GrainThief'
import '../../shared/cards/C/C069_LandConsolidation'
import assert from 'node:assert/strict'
import { assertRejectedUnchanged } from './_helpers/negative-rule-audit'
import { cardSession, disposeCardSessions, offers, offersCard, playMinor, stock } from './_helpers/single-card-session'
import * as audit41Future from './_helpers/audit/ae-negative-41-future'

const CARD_ID = 'D071_Changeover'
const ANYTIME_ID = 'D71-changeover-anytime'
const WOOD_FIELD = 'D075_WoodField'
const CROP_ROTATION_FIELD = 'E070_CropRotationField'
const GRAIN_THIEF = 'E112_GrainThief'

const setupHarvest = (options: {
  round?: number
  minorPlayed?: string[]
  occupationPlayed?: string[]
} = {}) => {
  const session = new GameSession(71)
  const state = session.getState().state
  state.players = state.players.slice(0, 2)
  stabilizeRandomHands(state.players)
  state.currentPlayerIndex = 0
  state.round = options.round ?? 4
  state.roundPhase = 'work'
  state.players.forEach((player, index) => {
    player.startPlayer = index === 0
    player.resources.food = 20
    setActiveWorkerCount(player, 1)
    markAllWorkersUsed(state, player)
  })
  const player = state.players[0]!
  player.minorPlayed = [CARD_ID, ...(options.minorPlayed ?? [])]
  player.occupationPlayed = [...(options.occupationPlayed ?? [])]
  player.fields = []
  session.loadState(state)
  return session
}

const expectSelection = (response: SessionResponse) => {
  expect(response.ok, response.error).toBe(true)
  expect(response.interaction.stateId).toBe('wait')
  if (response.interaction.stateId !== 'wait') throw new Error('expected wait')
  expect(response.interaction.sourceCard).toBe(CARD_ID)
  expect(response.interaction.request.kind).toBe('selection')
  return response.interaction.request.selection?.selectablePositions ?? []
}

const takeChangeover = (session: GameSession, response: SessionResponse) => {
  expect(response.interaction.anytimeActions.map((action) => action.id)).toContain(ANYTIME_ID)
  const next = session.takeAnytimeAction(0, ANYTIME_ID)
  expectSelection(next)
  return next
}

const expectHarvestFinished = (response: SessionResponse, round: number) => {
  expect(response.state.harvestReapSummary).toBeUndefined()
  expect(response.state.players[0]!.cardStates[CARD_ID]?.extraData?.selectedPositions).toBeUndefined()
  expect(response.state.players[0]!.resources.begging).toBe(0)
  expect(response.state.players[0]!.resources.food).toBe(18)
  expect(response.scores).toHaveLength(2)
  if (round === 14) {
    expect(response.state.gameOver).toBe(true)
    expect(response.interaction.stateId).toBe('gameover')
  } else {
    expect(response.state.round).toBe(round + 1)
    expect(response.state.roundPhase).toBe('work')
    expect(response.interaction.stateId).toBe('idle')
  }
}

const passHarvest = (session: GameSession, initial: SessionResponse) => {
  let response = initial
  for (let step = 0; step < 30 && response.ok && response.interaction.stateId === 'wait'; step += 1) {
    const interaction = response.interaction
    if (interaction.request.kind === 'feed') {
      response = session.resolveChoice(interaction.playerIndex, 'confirm', { selections: [] })
      continue
    }
    const options = (interaction.request.options ?? []).filter((option) => !option.disabled)
    const pass = options.find((option) => ['__pass__', '__skip__', '__done__', 'confirm'].includes(option.value))
    response = session.resolveChoice(interaction.playerIndex, pass?.value ?? 'confirm')
  }
  expect(response.ok, response.error).toBe(true)
  return response
}

describe('D071 Changeover session', () => {
  afterEach(disposeCardSessions)

  it('keeps a field left with one good by the harvest usable in the next round until it is used', () => {
    const session = setupHarvest()
    session.state.players[0]!.fields = [
      { row: 0, col: 2, stacks: [{ kind: 'grain', remaining: 2 }] },
      { row: 0, col: 3, stacks: [] },
    ]
    session.loadState(session.state)
    const eventCount = session.state.events.length

    let response = passHarvest(session, session.performRoundEnd())
    expect(response.state.round).toBe(5)
    expect(response.state.roundPhase).toBe('work')
    expect(response.state.players[0]!.fields[0]!.stacks).toEqual([{ kind: 'grain', remaining: 1 }])
    expect(response.state.events.slice(eventCount).filter((event) => event.type === 'card.triggered' && event.sourceCardId === CARD_ID)).toEqual([])

    response = takeChangeover(session, response)
    expect(expectSelection(response)).toEqual([{ row: 0, col: 2 }])
    response = session.commitSelectionChoice(0, { positions: [{ row: 0, col: 2 }] })
    response = resolveSkipChoice(session, response)

    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.fields[0]!.stacks).toEqual([])
    expect(session.getState().interaction.anytimeActions.map((action) => action.id)).not.toContain(ANYTIME_ID)
  })

  it('records the harvest while the card is in hand and offers the field once it is played in the next round', () => {
    const session = setupHarvest()
    const holder = session.state.players[0]!
    holder.minorPlayed = []
    holder.minorHand = [CARD_ID]
    holder.fields = [
      { row: 0, col: 2, stacks: [{ kind: 'grain', remaining: 2 }] },
      { row: 0, col: 3, stacks: [] },
    ]
    session.loadState(session.state)
    const eventCount = session.state.events.length

    let response = passHarvest(session, session.performRoundEnd())
    expect(response.state.round).toBe(5)
    expect(response.state.events.slice(eventCount).filter((event) => event.type === 'card.triggered' && event.sourceCardId === CARD_ID)).toEqual([])
    expect(response.interaction.anytimeActions.map((action) => action.id)).not.toContain(ANYTIME_ID)

    response = playMinor(session, CARD_ID)
    expect(response.state.players[0]!.minorPlayed).toContain(CARD_ID)
    response = takeChangeover(session, session.getState())
    expect(expectSelection(response)).toEqual([{ row: 0, col: 2 }])
  })

  it('offers a field to the player who plays the card after another player held it at the harvest', () => {
    const session = setupHarvest()
    const [holder, opponent] = session.state.players as [typeof session.state.players[0], typeof session.state.players[0]]
    holder.minorPlayed = []
    holder.minorHand = [CARD_ID]
    opponent.fields = [{ row: 0, col: 2, stacks: [{ kind: 'grain', remaining: 2 }] }]
    session.loadState(session.state)

    passHarvest(session, session.performRoundEnd())
    const state = session.state
    state.players[0]!.minorHand = ['__test_placeholder__']
    state.players[1]!.minorPlayed = [CARD_ID]
    state.currentPlayerIndex = 1
    session.loadState(state)

    expect(session.getState().interaction.anytimeActions.map((action) => action.id)).toContain(ANYTIME_ID)
    expect(expectSelection(session.takeAnytimeAction(1, ANYTIME_ID))).toEqual([{ row: 0, col: 2 }])
  })

  it('does not offer a field again after it changed, even when Land Consolidation recreates one vegetable', () => {
    const session = setupHarvest({ minorPlayed: ['C069_LandConsolidation'] })
    session.state.players[0]!.fields = [{ row: 0, col: 2, stacks: [{ kind: 'vegetable', remaining: 2 }] }]
    session.state.players[0]!.resources.grain = 1
    session.loadState(session.state)

    let response = passHarvest(session, session.performRoundEnd())
    expect(response.state.round).toBe(5)
    expect(response.state.players[0]!.fields[0]!.stacks).toEqual([{ kind: 'vegetable', remaining: 1 }])

    takeChangeover(session, response)
    response = session.commitSelectionChoice(0, { positions: [{ row: 0, col: 2 }] })
    expect(resolveNonSkipChoice(session, response).interaction).toMatchObject({ request: { kind: 'farm-select' } })
    response = session.commitSelectionChoice(0, { crops: [{ row: 0, col: 2, crop: 'grain' }] })
    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.fields[0]!.stacks).toEqual([{ kind: 'grain', remaining: 3 }])

    const consolidation = session.getState().interaction.anytimeActions.find((action) => action.sourceCard === 'C069_LandConsolidation')
    expect(consolidation).toBeDefined()
    response = session.takeAnytimeAction(0, consolidation!.id)
    if (response.interaction.stateId === 'wait' && response.interaction.request.kind === 'selection') {
      response = session.commitSelectionChoice(0, { positions: [{ row: 0, col: 2 }] })
    }
    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.fields[0]!.stacks).toEqual([{ kind: 'vegetable', remaining: 1 }])
    expect(session.getState().interaction.anytimeActions.map((action) => action.id)).not.toContain(ANYTIME_ID)
  })

  it.each(['minorHand', 'minorPlayed'] as const)('leaves the offer of another card after Forest as one question while Changeover is in %s', (zone) => {
    const session = cardSession({ players: 2, round: 5 }, (player, state) => {
      state.currentPlayerIndex = 0
      player.minorPlayed = ['B028_ForestryStudies']
      player[zone] = [...player[zone], CARD_ID]
      player.occupationHand = ['A125_Priest']
      stock(state, 'forest', { wood: 3 })
    })

    const offer = session.takeAction(0, 'forest')
    expect(offer.interaction).toMatchObject({ stateId: 'wait', sourceCard: 'B028_ForestryStudies', request: { kind: 'choice' } })
    expect(offers(offer).map((option) => option.value)).toContain('__skip__')

    const declined = session.resolveChoice(0, '__skip__')
    expect(declined.ok, declined.error).toBe(true)
    expect(offersCard(declined, 'B028_ForestryStudies')).toBe(false)
    expect(declined.state.players[0]!.resources.wood).toBe(3)
  })

  it('offers in the next round only the field the harvest left with one good', () => {
    const session = setupHarvest({ occupationPlayed: [GRAIN_THIEF] })
    session.state.players[0]!.fields = [
      { row: 0, col: 2, stacks: [{ kind: 'grain', remaining: 2 }] },
      { row: 0, col: 3, stacks: [{ kind: 'grain', remaining: 1 }] },
    ]
    session.loadState(session.state)

    let response = session.performRoundEnd()
    response = resolveTriggerIfPresent(session, response, GRAIN_THIEF)
    expect(resolveNonSkipChoice(session, response).interaction).toMatchObject({ sourceCard: GRAIN_THIEF })
    response = session.commitSelectionChoice(0, { positions: [{ row: 0, col: 3 }] })
    response = passHarvest(session, response)
    expect(response.state.round).toBe(5)
    expect(response.state.players[0]!.fields.map((field) => field.stacks[0]?.remaining)).toEqual([1, 1])

    response = takeChangeover(session, response)
    expect(expectSelection(response)).toEqual([{ row: 0, col: 2 }])
  })

  it('does not offer the action for a field that was not reaped this harvest', () => {
    const session = new GameSession(71)
    const state = session.getState().state
    state.players = state.players.slice(0, 2)
    stabilizeRandomHands(state.players)
    state.currentPlayerIndex = 0
    state.round = 2
    state.roundPhase = 'work'
    const player = state.players[0]!
    setWorkersAtHome(state, player, 2)
    player.minorPlayed.push(CARD_ID)
    player.fields = [{ row: 0, col: 2, stacks: [{ kind: 'grain', remaining: 1 }] }]
    session.loadState(state)

    const response = session.takeAction(0, 'farmland')

    expect(response.ok, response.error).toBe(true)
    expect(response.interaction.anytimeActions.map((action) => action.id)).not.toContain(ANYTIME_ID)
    expect(response.state.players[0]!.fields[0]!.stacks).toEqual([{ kind: 'grain', remaining: 1 }])
    expect(response.state.harvestReapSummary).toBeUndefined()
    expect(response.scores).toHaveLength(2)
  })

  it('offers only the ordinary field actually reaped to one crop', () => {
    const session = setupHarvest({ occupationPlayed: [GRAIN_THIEF] })
    session.state.players[0]!.fields = [
      { row: 0, col: 2, stacks: [{ kind: 'grain', remaining: 2 }] },
      { row: 0, col: 3, stacks: [{ kind: 'grain', remaining: 1 }] },
    ]
    session.loadState(session.state)

    let response = session.performRoundEnd()
    response = resolveTriggerIfPresent(session, response, GRAIN_THIEF)
    response = resolveNonSkipChoice(session, response)
    expect(response.interaction.stateId === 'wait' ? response.interaction.sourceCard : undefined)
      .toBe(GRAIN_THIEF)
    response = session.commitSelectionChoice(0, { positions: [{ row: 0, col: 3 }] })

    expect(response.state.players[0]!.fields.map((field) => field.stacks[0]?.remaining)).toEqual([1, 1])
    expect(response.state.harvestReapSummary?.[response.state.players[0]!.id]?.harvestedPositions)
      .toEqual([{ row: 0, col: 2 }])
    response = takeChangeover(session, response)
    expect(response.interaction.stateId === 'wait'
      ? response.interaction.request.selection?.selectablePositions
      : []).toEqual([{ row: 0, col: 2 }])
    const eventCount = response.state.events.length
    response = session.commitSelectionChoice(0, { positions: [{ row: 0, col: 2 }] })
    response = resolveSkipChoice(session, response)

    expect(response.state.players[0]!.fields[0]!.stacks).toEqual([])
    expect(response.state.players[0]!.fields[1]!.stacks).toEqual([{ kind: 'grain', remaining: 1 }])
    expect(response.state.events.slice(eventCount)).toEqual(expect.arrayContaining([
      expect.objectContaining({
        type: 'farm.cropRemoved',
        sourceCardId: CARD_ID,
        reason: 'cardEffect',
      }),
    ]))
    expect(response.state.log).toEqual(expect.arrayContaining([
      expect.objectContaining({ key: 'log.reapDetail' }),
      expect.objectContaining({
        key: 'log.farmCropRemoved',
        params: expect.objectContaining({ crops: { grain: 1 } }),
      }),
    ]))
    expectHarvestFinished(response, 4)
  })

  it.each([
    { round: 4, sow: true },
    { round: 4, sow: false },
    { round: 14, sow: true },
  ])('removes an ordinary reaped field, optionally sows it, and resumes round $round', ({ round, sow }) => {
    const session = setupHarvest({ round })
    session.state.players[0]!.fields = [
      { row: 0, col: 2, stacks: [{ kind: 'grain', remaining: 2 }] },
      { row: 0, col: 3, stacks: [] },
    ]
    session.state.players[0]!.resources.grain = 0
    session.loadState(session.state)

    let response = takeChangeover(session, session.performRoundEnd())
    const eventCount = response.state.events.length
    response = session.commitSelectionChoice(0, { positions: [{ row: 0, col: 2 }] })

    expect(response.state.players[0]!.fields[0]!.stacks).toEqual([])
    expect(response.interaction.stateId === 'wait' ? response.interaction.sourceCard : undefined).toBe(CARD_ID)
    if (sow) {
      response = resolveNonSkipChoice(session, response)
      expect(response.state.players[0]!.fields[0]!.stacks).toEqual([{ kind: 'grain', remaining: 3 }])
      expect(response.state.players[0]!.resources.grain).toBe(0)
    } else {
      response = resolveSkipChoice(session, response)
      expect(response.state.players[0]!.fields[0]!.stacks).toEqual([])
    }
    expect(response.state.events.slice(eventCount)).toEqual(expect.arrayContaining([
      expect.objectContaining({ type: 'farm.cropRemoved', sourceCardId: CARD_ID }),
      ...(sow ? [expect.objectContaining({ type: 'farm.sown', sourceCardId: CARD_ID })] : []),
    ]))
    expect(response.state.log).toEqual(expect.arrayContaining([
      expect.objectContaining({ key: 'log.reapDetail' }),
      expect.objectContaining({ key: 'log.farmCropRemoved' }),
      ...(sow ? [expect.objectContaining({ key: 'log.sow' })] : []),
    ]))
    expectHarvestFinished(response, round)
  })

  it('asks for the crop when two are available and still sows only that field', () => {
    const session = setupHarvest()
    session.state.players[0]!.fields = [
      { row: 0, col: 2, stacks: [{ kind: 'grain', remaining: 2 }] },
      { row: 0, col: 3, stacks: [] },
    ]
    Object.assign(session.state.players[0]!.resources, { grain: 0, vegetable: 1 })
    session.loadState(session.state)

    takeChangeover(session, session.performRoundEnd())
    const response = resolveNonSkipChoice(session, session.commitSelectionChoice(0, { positions: [{ row: 0, col: 2 }] }))
    expect(response.interaction).toMatchObject({
      stateId: 'wait',
      request: { kind: 'farm-select', farm: { selectableFields: [{ tile: { row: 0, col: 2 }, allowedCrops: ['grain', 'vegetable'] }] } },
    })
    assertRejectedUnchanged(session, () => session.commitSelectionChoice(0, { crops: [{ row: 0, col: 3, crop: 'grain' }] }))
    const sown = session.commitSelectionChoice(0, { crops: [{ row: 0, col: 2, crop: 'vegetable' }] })
    expect(sown.ok, sown.error).toBe(true)
    expect(sown.state.players[0]!.fields.map((field) => field.stacks)).toEqual([[{ kind: 'vegetable', remaining: 2 }], []])
  })

  it('removes and re-sows the same D075 virtual field', () => {
    const session = setupHarvest({ minorPlayed: [WOOD_FIELD] })
    const player = session.state.players[0]!
    player.resources.wood = 0
    player.cardStates[WOOD_FIELD] = {
      extraData: { cardFieldStacks: [{ crop: 'wood', remaining: 2 }] },
    }
    session.loadState(session.state)

    let response = session.performRoundEnd()
    expect(response.state.harvestReapSummary?.[player.id]?.harvestedPositions).toContainEqual({
      row: -1,
      col: 4075,
    })
    response = takeChangeover(session, response)
    expect(response.interaction.stateId === 'wait'
      ? response.interaction.request.selection?.selectablePositions
      : []).toEqual([{
      row: -1,
      col: 4075,
      sourceCard: WOOD_FIELD,
      groupKey: WOOD_FIELD,
      cardFieldSlot: 0,
    }])
    const eventCount = response.state.events.length
    response = session.commitSelectionChoice(0, { positions: [{ row: -1, col: 4075 }] })

    expect(response.state.players[0]!.cardStates[WOOD_FIELD]?.extraData?.cardFieldStacks).toEqual([null, null])
    response = resolveNonSkipChoice(session, response)

    expect(response.state.players[0]!.resources.wood).toBe(0)
    expect(response.state.players[0]!.cardStates[WOOD_FIELD]?.extraData?.cardFieldStacks).toEqual([
      { crop: 'wood', remaining: 3 },
      null,
    ])
    expect(response.state.events.slice(eventCount)).toEqual(expect.arrayContaining([
      expect.objectContaining({
        type: 'farm.cropRemoved',
        sourceCardId: CARD_ID,
        crops: [{
          location: { kind: 'card', playerId: player.id, cardId: WOOD_FIELD },
          crop: 'wood',
          amount: 1,
        }],
      }),
      expect.objectContaining({ type: 'farm.sown', sourceCardId: CARD_ID }),
    ]))
    expect(response.state.log).toEqual(expect.arrayContaining([
      expect.objectContaining({ key: 'log.farmCropRemoved' }),
      expect.objectContaining({ key: 'log.sow' }),
    ]))
    expectHarvestFinished(response, 4)
  })

  it.each([
    { acceptRotation: true },
    { acceptRotation: false },
  ])('resolves E070 before D071 sow when acceptRotation=$acceptRotation', ({ acceptRotation }) => {
    const session = setupHarvest({ minorPlayed: [CROP_ROTATION_FIELD] })
    const player = session.state.players[0]!
    player.resources.grain = 0
    player.resources.vegetable = 1
    player.cardStates[CROP_ROTATION_FIELD] = {
      extraData: { cardFieldStacks: [{ crop: 'grain', remaining: 2 }] },
    }
    session.loadState(session.state)

    let response = takeChangeover(session, session.performRoundEnd())
    const eventCount = response.state.events.length
    response = session.commitSelectionChoice(0, { positions: [{ row: -1, col: 5070 }] })

    expect(response.interaction.stateId === 'wait' ? response.interaction.sourceCard : undefined)
      .toBe(CROP_ROTATION_FIELD)
    expect(response.state.players[0]!.cardStates[CROP_ROTATION_FIELD]?.extraData?.cardFieldStacks).toEqual([null])
    if (acceptRotation) {
      response = resolveNonSkipChoice(session, response)
      expect(response.state.players[0]!.cardStates[CROP_ROTATION_FIELD]?.extraData?.cardFieldStacks).toEqual([
        { crop: 'vegetable', remaining: 2 },
      ])
      expect(response.state.players[0]!.resources.vegetable).toBe(0)
      expect(response.state.events.slice(eventCount).filter((event) => event.type === 'farm.sown'))
        .toEqual([expect.objectContaining({ sourceCardId: CROP_ROTATION_FIELD })])
    } else {
      response = resolveSkipChoice(session, response)
      expect(response.interaction.stateId === 'wait' ? response.interaction.sourceCard : undefined)
        .toBe(CARD_ID)
      response = resolveNonSkipChoice(session, response)
      expect(response.interaction.stateId === 'wait' && response.interaction.request.kind === 'farm-select'
        ? response.interaction.request.farm.selectableFields.map((field) => field.tile)
        : []).toEqual([{ row: -1, col: 5070 }])
      response = session.commitSelectionChoice(0, {
        crops: [{ row: -1, col: 5070, crop: 'grain' }],
      })
      expect(response.state.players[0]!.cardStates[CROP_ROTATION_FIELD]?.extraData?.cardFieldStacks).toEqual([
        { crop: 'grain', remaining: 3 },
      ])
      expect(response.state.events.slice(eventCount).filter((event) => event.type === 'farm.sown'))
        .toEqual([expect.objectContaining({ sourceCardId: CARD_ID })])
    }
    expect(response.state.events.slice(eventCount)).toEqual(expect.arrayContaining([
      expect.objectContaining({
        type: 'farm.cropRemoved',
        sourceCardId: CARD_ID,
        crops: [{
          location: { kind: 'card', playerId: player.id, cardId: CROP_ROTATION_FIELD },
          crop: 'grain',
          amount: 1,
        }],
      }),
    ]))
    expect(response.state.log).toEqual(expect.arrayContaining([
      expect.objectContaining({ key: 'log.farmCropRemoved' }),
      expect.objectContaining({ key: 'log.sow' }),
    ]))
    expectHarvestFinished(response, 4)
  })
})

describe('ae-negative-41-future', () => {
  const { sessions, ok, save, setup, finish, complete, sow, field, change } = audit41Future
  afterEach(() => sessions.splice(0).forEach(s => s.dispose()))
  it('D071 N1 real harvest leaves exactly one crop then public anytime discards it without gain and sows only that field',()=>{
   const s=setup('D071_Changeover',st=>{field(st,2);field(st,0,0,2);st.players[0]!.resources.vegetable=1},true,4),harvest=complete(s,['day-laborer','clay-pit','reed-bank','forest']),p=change(s);assert.equal(harvest.state.players[0]!.fields[0]!.stacks[0]!.remaining,1);assert.ok(p.interaction.stateId==='wait'&&p.interaction.request.kind==='selection');const q=ok(s.commitSelectionChoice(0,{positions:[{row:0,col:1}]}));assert.equal(q.state.players[0]!.resources.grain,1);assert.equal(q.state.players[0]!.fields[0]!.stacks.length,0);const bad=assertRejectedUnchanged(s,()=>s.commitSelectionChoice(0,{crops:[{row:0,col:2,crop:'vegetable'}]})),r=finish(s,sow(s,q,[{row:0,col:1,crop:'vegetable'}]),true,'C073_SeaweedFertilizer');assert.equal(r.state.players[0]!.resources.grain,1);assert.equal(r.state.players[0]!.resources.vegetable,0);assert.deepEqual(r.state.players[0]!.fields.slice(0,2).map(f=>f.stacks),[[{kind:'vegetable',remaining:2}],[]]);save('D071-N1',{harvest,p,q,bad,r})
  })
  it('D071 N2 exact one without harvest provenance two remaining after harvest and a held card never offer Changeover',()=>{
   for(const mode of ['unharvested','two','hand']){const s=setup('D071_Changeover',st=>field(st,mode==='unharvested'?1:mode==='two'?3:2),mode!=='hand',4),before=mode==='unharvested'?ok(s.getState()):complete(s),r=ok(s.takeAction(0,'farmland'));assert.ok(!r.interaction.anytimeActions.some(a=>a.sourceCard==='D071_Changeover'));assert.equal(r.state.players[0]!.fields[0]!.stacks[0]!.remaining,mode==='two'?2:1);save(`D071-N2-${mode}`,{before,r})}
  })
  it('D071 N3 two eligible harvested fields reject multi selection and declining limited Sow does not give the discarded crop',()=>{
   const s=setup('D071_Changeover',st=>{field(st,2);field(st,2,0,2)},true,4),harvest=complete(s,['day-laborer','clay-pit','reed-bank','forest']),p=change(s),bad=assertRejectedUnchanged(s,()=>s.commitSelectionChoice(0,{positions:[{row:0,col:1},{row:0,col:2}]})),q=ok(s.commitSelectionChoice(0,{positions:[{row:0,col:1}]})),r=finish(s,q);assert.equal(r.state.players[0]!.resources.grain,2);assert.equal(r.state.players[0]!.fields[0]!.stacks.length,0);assert.equal(r.state.players[0]!.fields[1]!.stacks[0]!.remaining,1);save('D071-N3',{harvest,p,bad,q,r})
  })
})
