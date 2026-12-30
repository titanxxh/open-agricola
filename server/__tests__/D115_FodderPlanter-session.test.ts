import { describe, expect, it, afterEach } from 'vitest'
import { GameSession, type SessionResponse } from '../game/authoritative-session'
import { markAllWorkersUsed, setWorkersAtHome } from '../../shared/domain/player'
import { stabilizeRandomHands } from './_helpers/stabilize-random-hands'
import '../../shared/cards/D/D115_FodderPlanter'
import '../../shared/cards/B/B068_Beanfield'
import '../../shared/cards/M/M111_NoTillFarming'
import '../../shared/cards/G/G142_ManureShoveler'
import assert from 'node:assert/strict'
import { assertRejectedUnchanged } from './_helpers/negative-rule-audit'
import * as audit04Harvest from './_helpers/audit/ae-negative-04-harvest'

const CARD_ID = 'D115_FodderPlanter'

const FILLER = '__test_placeholder__'

const setup = ({ played = true, species = ['sheep'], grain = 2, fields = 2, playerCount = 2, extra = [] as string[] } = {}) => {
  const session = new GameSession(6115, undefined, { playerCount })
  stabilizeRandomHands(session.state.players)
  const state = session.getState().state
  state.currentPlayerIndex = 0
  state.round = 4
  state.roundPhase = 'work'
  state.players.forEach((player) => {
    markAllWorkersUsed(state, player)
    player.minorHand = [FILLER]
    player.occupationHand = [FILLER]
    player.minorPlayed = []
    player.occupationPlayed = []
    player.pastures = []
    player.fields = []
    player.resources = {
      ...player.resources,
      wood: 0, clay: 0, reed: 0, stone: 0, food: 20, grain: 0, vegetable: 0,
      sheep: 0, boar: 0, cattle: 0, begging: 0,
    }
  })
  const player = state.players[0]!
  player.occupationHand = played ? [FILLER] : [CARD_ID]
  player.occupationPlayed = played ? [CARD_ID, ...extra] : []
  player.resources.grain = grain
  player.fields = Array.from({ length: fields }, (_, col) => ({ row: 0, col, stacks: [] }))
  species.forEach((animalType, index) => {
    const type = animalType as 'sheep' | 'boar'
    player.resources[type] = 2
    player.pastures.push({
      id: type, animalType: type, animalCount: 2, size: 2, stables: 1,
      tiles: [{ row: 1, col: index * 2 }, { row: 1, col: index * 2 + 1 }],
    })
  })
  if (!played) {
    state.round = 14
    state.roundPhase = 'work'
    state.actionSpaces.find((space) => space.id === '__test-worker-sink__')!.takenBy = []
    state.players.forEach((candidate) => setWorkersAtHome(state, candidate, 2))
  }
  session.loadState(state)
  return session
}

const options = (response: SessionResponse) => response.interaction.stateId === 'wait'
  ? response.interaction.request.options ?? []
  : []

const playOccupation = (session: GameSession) => {
  let response = session.takeAction(0, 'lessons')
  if (response.interaction.stateId === 'wait') {
    const card = options(response).find((option) => option.value === CARD_ID)
    if (card) response = session.resolveChoice(response.interaction.playerIndex, card.value)
  }
  return response
}

const arrange = (session: GameSession, keptSpecies: string[]) => {
  const player = session.getState().state.players[0]!
  return session.resolveChoice(0, 'confirm', keptSpecies.map((animalType) => ({
    id: animalType, zoneType: 'pasture', animalType,
    animalCount: player.resources[animalType as 'sheep' | 'boar'],
  })))
}

const enterSow = (session: GameSession, response: SessionResponse) => {
  expect(response.interaction).toMatchObject({
    stateId: 'wait', promptKey: 'ui.interactionFodderPlanterSow',
  })
  if (response.interaction.stateId !== 'wait') return response
  const accept = response.interaction.request.options?.find((option) => option.value !== '__skip__')
  expect(accept).toBeDefined()
  return session.resolveChoice(response.interaction.playerIndex, accept!.value)
}

describe('D115 Fodder Planter parity', () => {
  it('D115 S1: Fodder Planter is played as the first occupation', () => {
    const response = playOccupation(setup({ played: false, species: [] }))

    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.occupationPlayed).toContain(CARD_ID)
  })

  it('D115 S2: two kept newborn animal types allow sowing exactly two fields', () => {
    const session = setup({ species: ['sheep', 'boar'] })
    session.performRoundEnd()
    let response = enterSow(session, arrange(session, ['sheep', 'boar']))
    expect(response.interaction).toMatchObject({
      stateId: 'wait', request: { farm: { farmType: 'sow', maxSelections: 2 } },
    })

    response = session.commitSelectionChoice(0, { crops: [
      { row: 0, col: 0, crop: 'grain' },
      { row: 0, col: 1, crop: 'grain' },
    ] })

    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.resources.grain).toBe(0)
    expect(response.state.players[0]!.fields.map((field) => field.stacks)).toEqual([
      [{ kind: 'grain', remaining: 3 }], [{ kind: 'grain', remaining: 3 }],
    ])
  })

  it('D115 S3: one kept newborn limits sowing to one field', () => {
    const session = setup()
    session.performRoundEnd()
    let response = enterSow(session, arrange(session, ['sheep']))
    expect(response.interaction).toMatchObject({
      stateId: 'wait', request: { farm: { farmType: 'sow', maxSelections: 1 } },
    })

    response = session.commitSelectionChoice(0, {
      crops: [{ row: 0, col: 0, crop: 'grain' }],
    })

    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.resources.grain).toBe(1)
    expect(response.state.players[0]!.fields[0]!.stacks).toEqual([{ kind: 'grain', remaining: 3 }])
    expect(response.state.players[0]!.fields[1]!.stacks).toEqual([])
  })

  it('D115 S6: one newborn with one field and one crop sows on accept without a prompt', () => {
    const session = setup({ grain: 1, fields: 1 })
    session.performRoundEnd()
    const response = enterSow(session, arrange(session, ['sheep']))

    expect(response.ok, response.error).toBe(true)
    expect(response.interaction.stateId === 'wait' && response.interaction.request.kind === 'farm-select').toBe(false)
    expect(response.state.players[0]!.resources.grain).toBe(0)
    expect(response.state.players[0]!.fields[0]!.stacks).toEqual([{ kind: 'grain', remaining: 3 }])
  })

  it('D115 S7: two newborns with one field and one crop sow on accept without a prompt', () => {
    const session = setup({ species: ['sheep', 'boar'], grain: 1, fields: 1 })
    session.performRoundEnd()
    const response = enterSow(session, arrange(session, ['sheep', 'boar']))

    expect(response.ok, response.error).toBe(true)
    expect(response.interaction.stateId === 'wait' && response.interaction.request.kind === 'farm-select').toBe(false)
    expect(response.state.players[0]!.fields[0]!.stacks).toEqual([{ kind: 'grain', remaining: 3 }])
  })

  it('D115 S8: the newborn sow is not a Sow action, so Manure Shoveler gives no grain', () => {
    const session = setup({ grain: 1, playerCount: 3, extra: ['G142_ManureShoveler'] })
    session.performRoundEnd()
    const response = enterSow(session, arrange(session, ['sheep']))

    expect(response.ok, response.error).toBe(true)
    expect(response.interaction).toMatchObject({
      stateId: 'wait', request: { farm: { farmType: 'sow', maxSelections: 1 } },
    })
    expect(response.state.players[0]!.resources.grain).toBe(1)
  })

  it('D115 S9: a newborn lets the player sow on an empty card field, and only a crop it accepts', () => {
    const newbornWithBeanfield = (crop: 'vegetable' | 'grain') => {
      const session = setup({ grain: 0, fields: 0 })
      const { state } = session.getState()
      state.players[0]!.minorPlayed = ['B068_Beanfield']
      state.players[0]!.resources[crop] = 1
      session.loadState(state)
      session.performRoundEnd()
      return { session, response: arrange(session, ['sheep']) }
    }
    const { session, response } = newbornWithBeanfield('vegetable')
    const player = enterSow(session, response).state.players[0]!
    expect(player.resources.vegetable).toBe(0)
    expect(player.cardStates.B068_Beanfield?.extraData?.cardFieldStacks).toEqual([{ crop: 'vegetable', remaining: 2 }])

    expect(newbornWithBeanfield('grain').response.interaction).not.toMatchObject({ promptKey: 'ui.interactionFodderPlanterSow' })
  })

  it('D115 S10: a newborn never lets the player sow outside a field', () => {
    const newbornWithNoTill = (fields: number) => {
      const session = setup({ grain: 1, fields })
      const { state } = session.getState()
      state.players[0]!.minorPlayed = ['M111_NoTillFarming']
      session.loadState(state)
      session.performRoundEnd()
      return { session, response: arrange(session, ['sheep']) }
    }
    const noField = newbornWithNoTill(0).response
    expect(noField.interaction.stateId).toBe('idle')
    expect(noField.state.players[0]!.resources.grain).toBe(1)

    const { session, response } = newbornWithNoTill(1)
    const player = enterSow(session, response).state.players[0]!
    expect(player.resources.grain).toBe(0)
    expect(player.fields[0]!.stacks).toEqual([{ kind: 'grain', remaining: 3 }])
  })

  it('D115 S4: the newborn-based sow may be declined', () => {
    const session = setup()
    session.performRoundEnd()
    const offered = arrange(session, ['sheep'])
    expect(offered.interaction).toMatchObject({
      stateId: 'wait', promptKey: 'ui.interactionFodderPlanterSow',
    })

    const response = session.resolveChoice(0, '__skip__')

    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.resources.grain).toBe(2)
    expect(response.state.players[0]!.fields.every((field) => field.stacks.length === 0)).toBe(true)
  })

  it('D115 S5: a discarded newborn gives no Fodder Planter sow', () => {
    const session = setup()
    session.performRoundEnd()

    const response = arrange(session, [])

    expect(response.ok, response.error).toBe(true)
    expect(response.state.round).toBe(5)
    expect(response.interaction.stateId).toBe('idle')
    expect(response.state.players[0]!.resources.grain).toBe(2)
    expect(response.state.players[0]!.fields.every((field) => field.stacks.length === 0)).toBe(true)
  })
})

describe('ae-negative-04-harvest', () => {
  const { PLANTER, sessions, ok, options, nursery, breeding, arrange, sowMenu } = audit04Harvest
  afterEach(() => sessions.splice(0).forEach(s => s.dispose()))
  describe('Fodder Planter newborn-limited crop sow', () => {
    it('D115 N1 actual first occupation play grants no work-phase crop or second activation', () => {
      const s = nursery({ played: false, species: [] })
      let r = ok(s.takeAction(0, 'lessons'))
      if (!r.state.players[0]!.occupationPlayed.includes(PLANTER)) {
        assert(options(r).some(o => o.value === PLANTER)); r = ok(s.resolveChoice(0, PLANTER))
      }
      assert(r.state.players[0]!.occupationPlayed.includes(PLANTER)); assert.equal(r.state.players[0]!.resources.food, 20)
      assert.equal(r.state.players[0]!.resources.grain, 3); assert(r.state.players[0]!.fields.every(f => !f.stacks.length))
      assertRejectedUnchanged(s, () => s.resolveChoice(0, PLANTER))
    })
    it('D115 N2 one housed newborn rejects excess fields noncrops and missing vegetables before legal sow', () => {
      const s = nursery(); breeding(s); sowMenu(s, arrange(s), 1)
      assertRejectedUnchanged(s, () => s.commitSelectionChoice(0, { crops: [{ row: 1, col: 1, crop: 'grain' }, { row: 1, col: 2, crop: 'grain' }] }))
      assertRejectedUnchanged(s, () => s.commitSelectionChoice(0, { crops: [{ row: 1, col: 1, crop: 'wood' }] }))
      assertRejectedUnchanged(s, () => s.commitSelectionChoice(0, { crops: [{ row: 1, col: 1, crop: 'vegetable' }] }))
      assertRejectedUnchanged(s, () => s.commitSelectionChoice(0, { crops: [{ row: 1, col: 0, crop: 'grain' }] }))
      const r = ok(s.commitSelectionChoice(0, { crops: [{ row: 1, col: 1, crop: 'grain' }] }))
      assert.equal(r.state.players[0]!.resources.grain, 2); assert.deepEqual(r.state.players[0]!.fields.map(f => f.stacks), [[{ kind: 'grain', remaining: 3 }], [], []])
    })
    it('D115 N3 two newborns reject a third field before mixed crop sow', () => {
      const s = nursery({ species: ['sheep', 'boar'], grain: 2, vegetable: 1 }); breeding(s); sowMenu(s, arrange(s, 3, 3), 2)
      assertRejectedUnchanged(s, () => s.commitSelectionChoice(0, { crops: [{ row: 1, col: 1, crop: 'grain' }, { row: 1, col: 2, crop: 'grain' }, { row: 1, col: 3, crop: 'vegetable' }] }))
      assertRejectedUnchanged(s, () => s.commitSelectionChoice(1, { crops: [{ row: 1, col: 1, crop: 'grain' }] }))
      const r = ok(s.commitSelectionChoice(0, { crops: [{ row: 1, col: 1, crop: 'grain' }, { row: 1, col: 2, crop: 'vegetable' }] }))
      assert.equal(r.state.players[0]!.resources.grain, 1); assert.equal(r.state.players[0]!.resources.vegetable, 0)
      assert.deepEqual(r.state.players[0]!.fields.map(f => f.stacks), [[{ kind: 'grain', remaining: 3 }], [{ kind: 'vegetable', remaining: 2 }], []])
    })
    it('D115 N3b duplicate sow coordinates represent at most one field and one seed', () => {
      const s = nursery({ species: ['sheep', 'boar'], grain: 2 }); breeding(s); sowMenu(s, arrange(s, 3, 3), 2)
      const r = s.commitSelectionChoice(0, { crops: [{ row: 1, col: 1, crop: 'grain' }, { row: 1, col: 1, crop: 'grain' }] })
      ok(r)
      assert.equal(r.state.players[0]!.resources.grain, 1)
      assert.deepEqual(r.state.players[0]!.fields.map(f => f.stacks), [[{ kind: 'grain', remaining: 3 }], [], []])
    })
    it('D115 N4 no newborn no seed or no field never plants a crop', () => {
      const none = nursery({ species: [] }); for (const p of none.state.players) markAllWorkersUsed(none.state, p)
      const noBirth = ok(none.performRoundEnd()); assert.equal(noBirth.state.round, 5); assert.equal(noBirth.interaction.stateId, 'idle')
      for (const config of [{ grain: 0 }, { fields: 0 }]) {
        const s = nursery(config); breeding(s); const r = arrange(s)
        assert.equal(r.state.round, 5); assert.equal(r.interaction.stateId, 'idle'); assert(r.state.players[0]!.fields.every(f => !f.stacks.length))
      }
    })
    it('D115 N5 a newborn without an accommodation slot grants no sow', () => {
      const s = nursery({ stable: false }); breeding(s)
      const r = arrange(s, 2, 0, true)
      assert.equal(r.state.players[0]!.resources.sheep, 2); assert.equal(r.state.players[0]!.resources.cattle, 1)
      assert.equal(r.state.round, 5); assert.equal(r.interaction.stateId, 'idle'); assert.equal(r.state.players[0]!.resources.grain, 3)
    })
    it('D115 N6 decline preserves crops and stale work-phase sow is rejected', () => {
      const s = nursery(); breeding(s); const offered = arrange(s)
      assert.equal(options(offered).some(o => o.value === '__skip__'), true)
      const r = ok(s.resolveChoice(0, '__skip__'))
      assert.equal(r.state.players[0]!.resources.grain, 3); assert(r.state.players[0]!.fields.every(f => !f.stacks.length))
      assertRejectedUnchanged(s, () => s.commitSelectionChoice(0, { crops: [{ row: 1, col: 1, crop: 'grain' }] }))
      assert.equal(r.state.round, 5)
    })
  })
})
