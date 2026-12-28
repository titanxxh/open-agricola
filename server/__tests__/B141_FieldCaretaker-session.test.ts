import { type SessionResponse } from '../game/authoritative-session'
import { setWorkersAtHome } from '../../shared/domain/player'
import { stabilizeRandomHands } from './_helpers/stabilize-random-hands'
import { autoAdvanceRoundEnd } from './_helpers/round-end'

import { describe, expect, it, afterEach } from 'vitest'
import { GameSession } from '../game/authoritative-session'
import { markAllWorkersUsed } from '../../shared/domain/player'
import '../../shared/cards/B/B141_FieldCaretaker'
import { B141_FieldCaretaker_impl } from '../../shared/cards/B/B141_FieldCaretaker'
import assert from 'node:assert/strict'
import { assertRejectedUnchanged } from './_helpers/negative-rule-audit'
import * as audit29Exchanges from './_helpers/audit/ae-negative-29-exchanges'

const CARD_ID = 'B141_FieldCaretaker'
const VIRTUAL_COL = 2141
const harvestRounds = [4, 7, 9, 11, 13, 14]

const setup = (options?: {
  resources?: Partial<{ grain: number; vegetable: number; wood: number; stone: number; food: number; clay: number }>
  round?: number
  stacks?: { crop: 'grain' | 'vegetable' | 'wood' | 'stone'; remaining: number }[]
}) => {
  const session = new GameSession(42)
  const state = session.getState().state
  state.players = state.players.slice(0, 2)
  state.currentPlayerIndex = 0
  state.round = options?.round ?? 1
  state.roundPhase = 'work'
  state.roundActionOrder = state.roundActionOrder.map(() => null)
  state.roundActionOrder[0] = 'grain-utilization'

  const player = state.players[0]!
  player.workersAvailable = options?.round && harvestRounds.includes(options.round) ? 0 : 2
  player.resources.food = options?.resources?.food ?? 10
  player.resources.grain = options?.resources?.grain ?? 0
  player.resources.vegetable = options?.resources?.vegetable ?? 0
  player.resources.wood = options?.resources?.wood ?? 0
  player.resources.stone = options?.resources?.stone ?? 0
  player.resources.clay = options?.resources?.clay ?? 0
  player.fields = []
  for (const p of state.players) {
    p.minorHand = ['__test_placeholder__']
    p.occupationHand = ['__test_placeholder__']
  }
  player.minorPlayed.push(CARD_ID)
  if (options?.stacks) {
    player.cardStates = player.cardStates ?? {}
    player.cardStates[CARD_ID] = { extraData: { cardFieldStacks: options.stacks } }
  }
  if (options?.round && harvestRounds.includes(options.round)) {
    for (const p of state.players) {
      markAllWorkersUsed(state, p)
      p.resources.food = 10
    }
  }
  session.loadState(state)
  return session
}

describe('B141 FieldCaretaker — cardField crops', () => {
  it.each(['grain', 'vegetable'] as const)(
    'allows sowing %s on virtual tile',
    (crop) => {
      const session = setup({ resources: { [crop]: 2 } })
      const resp = session.takeAction(0, 'grain-utilization')
      expect(resp.ok).toBe(true)
      expect(resp.interaction.stateId).toBe('wait')
      if (resp.interaction.stateId === 'wait' && resp.interaction.request.farm.farmType === 'sow') {
        const cardField = resp.interaction.request.farm.selectableFields.find(
          (f) => f.tile.row === -1 && f.tile.col === VIRTUAL_COL,
        )
        expect(cardField).toBeDefined()
        expect(cardField?.allowedCrops).toContain(crop)
      }
      const next = session.commitSelectionChoice(0, {
        crops: [{ row: -1, col: VIRTUAL_COL, crop }],
      })
      expect(next.ok).toBe(true)
      const player = next.state.players[0]!
      expect(player.cardStates?.[CARD_ID]?.extraData?.cardFieldStacks).toEqual([
        { crop, remaining: crop === 'grain' || crop === 'wood' ? 3 : 2 },
      ])
      expect(player.resources[crop]).toBe(1)
    },
  )

  it('harvest produces +1 of sown crop and updates summary/log', () => {
    const session = setup({
      round: 4,
      stacks: [{ crop: 'grain', remaining: 2 }],
    })
    const resp = session.performRoundEnd()
    expect(resp.ok).toBe(true)
    const player = resp.state.players[0]!
    expect(player.resources.grain).toBe(1)
    expect(player.cardStates?.[CARD_ID]?.extraData?.cardFieldStacks).toEqual([
      { crop: 'grain', remaining: 1 },
    ])
    const logs = resp.state.log
    const reapDetail = logs.find(
      (e) => e.key === 'log.reapDetail' && (e.params as { player?: string })?.player === player.name,
    )
    expect(reapDetail).toBeDefined()
    expect((reapDetail!.params as { resources: { grain?: number } }).resources.grain).toBeGreaterThanOrEqual(1)
  })

  it('onBuy XOR pending shows three options (gain only / pay 1 clay+2 grain / pay 3 clay+3 grain)', () => {
    const session = setup()
    const state = session.getState().state
    const flow = B141_FieldCaretaker_impl.effect.onBuy!(state, state.players[0]!)
    expect(flow).toMatchObject({ type: 'xor', optional: true })
    const xor = flow as Extract<typeof flow, { type: 'xor' }>
    expect(xor.children).toHaveLength(3)
    expect(xor.children[0]).toMatchObject({ type: 'leaf', actionId: 'gain', params: { grain: 1 } })
    expect(xor.children[1]).toMatchObject({ type: 'seq' })
    expect(xor.children[2]).toMatchObject({ type: 'seq' })
  })
})

describe('B141 Field Caretaker parity', () => {
  const CARD_ID = 'B141_FieldCaretaker'

  const FILLER = '__test_placeholder__'

  const VIRTUAL_COL = 2141

  type Crop = 'grain' | 'vegetable' | 'wood' | 'stone'

  const setup = ({
    played = false, round = 10, resources = {}, ordinaryFields = 0,
  }: {
    played?: boolean
    round?: number
    resources?: Partial<Record<Crop | 'food' | 'clay', number>>
    ordinaryFields?: number
  } = {}) => {
    const session = new GameSession(6141 + round, undefined, { playerCount: 3 })
    const state = session.getState().state
    stabilizeRandomHands(state.players)
    state.currentPlayerIndex = 0
    state.round = round
    state.roundPhase = 'work'
    state.roundActionOrder = [
      'grain-utilization',
      ...state.roundActionOrder.filter((id) => id !== 'grain-utilization'),
    ]
    state.actionSpaces.forEach((space) => { space.takenBy = [] })
    state.players.forEach((player, index) => {
      setWorkersAtHome(state, player, index === 0 ? 2 : 0)
      player.minorHand = [FILLER]
      player.occupationHand = [FILLER]
      player.minorPlayed = []
      player.occupationPlayed = []
      player.cardStates = {}
      player.fields = []
      Object.assign(player.resources, {
        wood: 0, clay: 0, reed: 0, stone: 0, food: 20, grain: 0, vegetable: 0,
        sheep: 0, boar: 0, cattle: 0, begging: 0,
      })
    })
    const owner = state.players[0]!
    owner.occupationHand = played ? [FILLER] : [CARD_ID]
    owner.occupationPlayed = played ? [CARD_ID] : []
    owner.fields = Array.from({ length: ordinaryFields }, (_, col) => ({
      row: 2, col: col + 1, stacks: [],
    }))
    Object.assign(owner.resources, resources)
    session.loadState(state)
    return session
  }

  const options = (response: SessionResponse) => response.interaction.stateId === 'wait'
    ? response.interaction.request.options ?? []
    : []

  const playOccupation = (session: GameSession) => {
    let response = session.takeAction(0, 'lessons')
    if (response.interaction.stateId === 'wait'
      && response.state.players[0]!.occupationHand.includes(CARD_ID)) {
      const card = options(response).find((option) => option.value === CARD_ID)
      expect(card, JSON.stringify(response.interaction)).toBeDefined()
      response = session.resolveChoice(response.interaction.playerIndex, card!.value)
    }
    return response
  }

  const chooseExchange = (session: GameSession, response: SessionResponse, index: number) => {
    expect(response.interaction.stateId).toBe('wait')
    if (response.interaction.stateId !== 'wait') return response
    const choices = options(response).filter((option) => option.value !== '__skip__')
    expect(choices[index], JSON.stringify(response.interaction)).toBeDefined()
    return session.resolveChoice(response.interaction.playerIndex, choices[index]!.value)
  }

  const sowCardField = (session: GameSession, crop: Crop) => {
    let response = session.takeAction(0, 'grain-utilization')
    expect(response.ok, response.error).toBe(true)
    if (response.interaction.stateId === 'wait'
      && response.interaction.request.kind === 'choice') {
      const sow = options(response).find((option) =>
        option.value === 'sow' || option.labelKey === 'actions.sow.name')
      expect(sow, JSON.stringify(response.interaction)).toBeDefined()
      response = session.resolveChoice(response.interaction.playerIndex, sow!.value)
    }
    expect(response.interaction).toMatchObject({
      stateId: 'wait', request: { kind: 'farm-select', farm: { farmType: 'sow' } },
    })
    return session.commitSelectionChoice(0, {
      crops: [{ row: -1, col: VIRTUAL_COL, crop }],
    })
  }

  const cardFieldStacks = (response: SessionResponse) =>
    response.state.players[0]!.cardStates[CARD_ID]?.extraData?.cardFieldStacks

  for (const { scenario, clay, choiceIndex, grain } of [
    { scenario: 'S1', clay: 0, choiceIndex: 0, grain: 1 },
    { scenario: 'S2', clay: 1, choiceIndex: 1, grain: 2 },
    { scenario: 'S3', clay: 3, choiceIndex: 2, grain: 3 },
  ]) {
    it(`B141 ${scenario}: choosing the ${clay}-clay exchange gains ${grain} grain`, () => {
      const session = setup({ resources: { clay } })
      const response = chooseExchange(session, playOccupation(session), choiceIndex)

      expect(response.ok, response.error).toBe(true)
      expect(response.state.players[0]!.occupationPlayed).toContain(CARD_ID)
      expect(response.state.players[0]!.resources).toMatchObject({ clay: 0, grain })
    })
  }

  it('B141 S4: declining every immediate exchange keeps all clay and gains no grain', () => {
    const session = setup({ resources: { clay: 3 } })
    const offered = playOccupation(session)
    expect(options(offered).some((option) => option.value === '__skip__')).toBe(true)

    const response = session.resolveChoice(offered.interaction.playerIndex, '__skip__')

    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.resources).toMatchObject({ clay: 3, grain: 0 })
  })

  it('B141 S5: with one clay only the free and one-clay exchange branches are available', () => {
    const session = setup({ resources: { clay: 1 } })
    const offered = playOccupation(session)

    expect(options(offered).filter((option) => option.value !== '__skip__')).toHaveLength(2)
    const response = chooseExchange(session, offered, 1)
    expect(response.state.players[0]!.resources).toMatchObject({ clay: 0, grain: 2 })
  })

  for (const { scenario, crop, expected } of [
    { scenario: 'S6a', crop: 'grain' as const, expected: 3 },
    { scenario: 'S6b', crop: 'vegetable' as const, expected: 2 },
  ]) {
    it(`B141 ${scenario}: the card field accepts one ${crop} seed with its normal stack`, () => {
      const response = sowCardField(setup({ played: true, resources: { [crop]: 1 } }), crop)

      expect(response.ok, response.error).toBe(true)
      expect(response.state.players[0]!.resources[crop]).toBe(0)
      expect(cardFieldStacks(response)).toEqual([{ crop, remaining: expected }])
    })
  }

  it('B141 S8: the card field is excluded from the ordinary-field scoring category', () => {
    const session = setup({ played: true, round: 14, ordinaryFields: 1 })
    const state = session.getState().state
    state.players.forEach((player) => markAllWorkersUsed(state, player))
    session.loadState(state)

    const response = autoAdvanceRoundEnd(session)

    expect(response.ok, response.error).toBe(true)
    expect(response.state.gameOver).toBe(true)
    expect(response.scores[0]!.categories.find((category) => category.key === 'fields'))
      .toMatchObject({ quantity: 1, total: -1 })
  })
})

describe('ae-negative-29-exchanges', () => {
  const { sessions, save, ok, make, finish, choose, buy, caretaker } = audit29Exchanges
  afterEach(() => sessions.splice(0).forEach(s => s.dispose()));
  it('B141 N1 actual occupation selects each printed zero one and three clay exchange without excess grain', () => { const results = []; for (const [clay, grain] of [[0, 1], [1, 2], [3, 3]]) {
      const s = caretaker(clay!), p = buy(s, 'B141_FieldCaretaker'), r = finish(s, choose(s, p, o => o.effectPreview?.kind === 'resourceExchange' && o.effectPreview.resourcesGained?.grain === grain));
      assert.deepEqual([r.state.players[0]!.resources.clay, r.state.players[0]!.resources.grain], [0, grain]);
      results.push({ p, r });
  } save('B141-N1', results); });
  it('B141 N2 insufficient three clay branch rejects and legal cheaper branch continues while decline preserves clay', () => { const s = caretaker(1), p = buy(s, 'B141_FieldCaretaker'), bad = assertRejectedUnchanged(s, () => s.resolveChoice(0, 'xor:2')), r = finish(s, choose(s, p, o => o.effectPreview?.kind === 'resourceExchange' && o.effectPreview.resourcesGained?.grain === 2)); assert.deepEqual([r.state.players[0]!.resources.clay, r.state.players[0]!.resources.grain], [0, 2]); const t = caretaker(3), start = buy(t, 'B141_FieldCaretaker'), decline = finish(t, choose(t, start, o => o.value === '__skip__')); assert.deepEqual([decline.state.players[0]!.resources.clay, decline.state.players[0]!.resources.grain], [3, 0]); save('B141-N2', { p, bad, r, start, decline }); });
  it('B141 N3 card field uses one seed and rejects two simultaneous crops and ordinary scoring excludes its virtual tile', () => { const results = []; for (const crop of ['grain', 'vegetable'] as const) {
      const s = make('B141_FieldCaretaker', true, 3, state => state.players[0]!.resources[crop] = 1);
      let p = ok(s.takeAction(0, 'grain-utilization'));
      if (p.interaction.stateId === 'wait' && p.interaction.request.kind === 'choice')
          p = choose(s, p, o => o.labelKey === 'actions.sow.name');
      assert.ok(p.interaction.stateId === 'wait' && p.interaction.request.kind === 'farm-select');
      const bad = assertRejectedUnchanged(s, () => s.commitSelectionChoice(0, { crops: [{ row: -1, col: 2141, crop }, { row: -1, col: 2141, crop }] })), r = finish(s, ok(s.commitSelectionChoice(0, { crops: [{ row: -1, col: 2141, crop }] })));
      assert.equal(r.state.players[0]!.resources[crop], 0);
      assert.deepEqual(r.state.players[0]!.cardStates.B141_FieldCaretaker?.extraData?.cardFieldStacks, [{ crop, remaining: crop === 'grain' ? 3 : 2 }]);
      assert.ok(r.scores);
      assert.equal(r.scores[0]!.categories.find(c => c.key === 'fields')?.total, -1);
      results.push({ p, bad, r });
  } save('B141-N3', results); });
})

describe('B141_FieldCaretaker card field takes only crops an ordinary field takes (S6c, S6d)', () => {
  const CARD = 'B141_FieldCaretaker'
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
    return farm.farmType === 'sow' ? farm.selectableFields.find(f => f.tile.row === -1 && f.tile.col === 2141) : undefined
  }

  it.each(['wood', 'stone'] as const)('a plain Sow does not plant %s on the card', crop => {
    const session = prepare(owner => { owner.resources[crop] = 1 })
    const response = session.takeAction(0, 'grain-utilization')
    expect(cardSlot(response)?.allowedCrops ?? []).not.toContain(crop)
    const planted = session.commitSelectionChoice(0, { crops: [{ row: -1, col: 2141, crop }] })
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
    const planted = session.commitSelectionChoice(0, { crops: [{ row: -1, col: 2141, crop: 'wood' }] })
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
