import { describe, expect, it, vi } from 'vitest'
import { GameSession, type SessionResponse } from '../game/authoritative-session'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { rehydrateState, serializeSessionSnapshot } from '../../shared/session/serialization'
import { cardInfoboxText, eventInfoboxText } from '../../shared/projections/card-infobox'
import { resolveLogPlayerNames } from '../../shared/events/log-player-names'
import { createWorkSession } from './_helpers/session-fixtures'
import { requireActiveCardRegistry } from '../../shared/cards/active-registry'
import { EngineStack } from '../../shared/engine/engine-stack'

const CARD_ID = 'D159_ReedSeller'
const SALE = 'D159-reed-seller-anytime'

const setup = (playerCount = 4) => {
  const session = new GameSession(893159, undefined, { playerCount })
  for (const player of session.state.players) {
    player.minorHand = ['__test_placeholder__']
    player.occupationHand = ['__test_placeholder__']
    player.resources.food = 3
  }
  session.state.players[0]!.occupationHand = [CARD_ID, '__test_placeholder__']
  session.state.players[0]!.resources.reed = 2
  session.state.roundPhase = 'work'
  session.loadState(session.state)
  let response = session.takeAction(0, 'lessons')
  if (!response.state.players[0]!.occupationPlayed.includes(CARD_ID)) response = session.resolveChoice(0, CARD_ID)
  expect(response.ok, response.error).toBe(true)
  expect(response.state.players[0]!.occupationPlayed).toContain(CARD_ID)
  return session
}

const confirmSwitches = (session: GameSession, initial: SessionResponse): SessionResponse => {
  let response = initial
  for (let step = 0; step < 8 && response.interaction.stateId === 'wait' && response.interaction.request.kind === 'confirm-player-switch'; step++) {
    response = session.resolveChoice(response.interaction.request.fromPlayerIndex, 'confirm')
    expect(response.ok, response.error).toBe(true)
  }
  return response
}

const answer = (session: GameSession, initial: SessionResponse, player: number, value: string) => {
  const response = confirmSwitches(session, initial)
  expect(response.interaction.stateId).toBe('wait')
  expect(response.interaction.playerIndex).toBe(player)
  expect(response.interaction.sourceCard).toBe(CARD_ID)
  const answered = session.resolveChoice(player, value)
  expect(answered.ok, answered.error).toBe(true)
  return answered
}

describe('D159 Reed Seller', () => {
  it.each([0, 1, 2])('projects buyer affordability at %i food after restoring the sale', (food) => {
    let session = setup(2)
    session.state.players[1]!.resources.food = food
    let response = confirmSwitches(session, session.takeAnytimeAction(0, SALE))
    const resources = structuredClone(response.state.players.map((player) => player.resources))
    const sale = structuredClone(response.state.players[0]!.cardStates[CARD_ID])
    session = new GameSession(rehydrateState(JSON.parse(JSON.stringify(serializeSessionSnapshot(session.state, session)))))
    response = session.getState()
    expect(response.state.players.map((player) => player.resources)).toEqual(resources)
    expect(response.state.players[0]!.cardStates[CARD_ID]).toEqual(sale)
    const before = structuredClone(response.state.players)
    expect(response.interaction.playerIndex).toBe(1)
    const buy = response.interaction.request.options.find((option) => option.value === 'buy')!
    expect(buy.disabled).toBe(food < 2)
    const sync = session.buildSyncPayload(response, [response.state.players[1]!.id])
    expect(sync.interaction.playerIndex).toBe(1)
    expect(sync.interaction.request.options.find((option) => option.value === 'buy')).toEqual(buy)
    expect(response.interaction.request.options.find((option) => option.value === 'decline')?.disabled).not.toBe(true)
    if (food < 2) {
      expect(buy.disabledReasonKey).toBe('cards.D159_ReedSeller.buyDisabled')
      response = session.resolveChoice(1, 'buy')
      expect(response.ok).toBe(false)
      expect(response.state.players).toEqual(before)
    }
    response = confirmSwitches(session, session.resolveChoice(1, food < 2 ? 'decline' : 'buy'))
    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.resources).toMatchObject({ reed: 1, food: food < 2 ? 6 : 5 })
    expect(response.state.players[1]!.resources.food).toBe(food < 2 ? food : 0)
  })

  it('refreshes the disabled purchase after the buyer cooks without settling twice', () => {
    const session = setup(2)
    const buyer = session.state.players[1]!
    buyer.resources.food = 1
    buyer.resources.sheep = 1
    buyer.houseAnimals = Object.fromEntries(buyer.roomTiles.slice(0, 1).map(tile => [`${tile.row}-${tile.col}`, 'sheep']));
    buyer.improvements = ['Major_Fireplace1']
    let response = confirmSwitches(session, session.takeAnytimeAction(0, SALE))
    expect(response.interaction.request.options.find((option) => option.value === 'buy'))
      .toMatchObject({ disabled: true, disabledReasonKey: expect.any(String) })
    const before = structuredClone(response.state.players)
    const rejected = session.resolveChoice(1, 'buy')
    expect(rejected.ok).toBe(false)
    expect(rejected.state.players).toEqual(before)
    expect(rejected.interaction.playerIndex).toBe(1)
    response = session.takeAnytimeAction(1, 'exchange')
    expect(response.ok, response.error).toBe(true)
    const cooking = response.interaction.request.options.find((option) =>
      option.effectPreview?.kind === 'resourceExchange' && option.effectPreview.resourcesPaid?.sheep === 1)!
    response = session.resolveChoice(1, cooking.value)
    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[1]!.resources.food).toBe(3)
    expect(response.interaction.request.options.find((option) => option.value === 'buy')?.disabled).not.toBe(true)
    response = confirmSwitches(session, session.resolveChoice(1, 'buy'))
    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.resources).toMatchObject({ food: 5, reed: 1 })
    expect(response.state.players[1]!.resources).toMatchObject({ food: 1, reed: 1, sheep: 0 })
    expect(response.state.players[0]!.cardStates[CARD_ID]?.extraData?.sale).toBeUndefined()
  })

  it.each([false, true])('transfers only the chosen buyer payment when several players are willing: %s', (multiple) => {
    const session = setup()
    let response = session.takeAnytimeAction(0, SALE)
    expect(response.ok, response.error).toBe(true)
    response = answer(session, response, 1, 'buy')
    expect(response.state.players[1]!.resources.food).toBe(3)
    response = answer(session, response, 2, multiple ? 'buy' : 'decline')
    response = answer(session, response, 3, 'decline')
    response = confirmSwitches(session, response)
    if (multiple) {
      expect(response.interaction.playerIndex).toBe(0)
      const before = structuredClone(response.state.players)
      const rejected = session.resolveChoice(0, response.state.players[3]!.id)
      expect(rejected.ok).toBe(false)
      expect(rejected.state.players).toEqual(before)
      response = session.resolveChoice(0, response.state.players[2]!.id)
    }
    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.resources).toMatchObject({ reed: 1, food: 5 })
    expect(response.state.players[multiple ? 2 : 1]!.resources).toMatchObject({ reed: 1, food: 1 })
    expect(response.state.players[multiple ? 1 : 2]!.resources.food).toBe(3)
  })

  it('lets an initially unaffordable buyer cook before accepting and rejects premature acceptance', () => {
    const session = setup()
    const buyer = session.state.players[1]!
    buyer.resources.food = 1
    buyer.resources.sheep = 1
    buyer.houseAnimals = Object.fromEntries(buyer.roomTiles.slice(0, 1).map(tile => [`${tile.row}-${tile.col}`, 'sheep']));
    buyer.improvements = ['Major_Fireplace1']
    let response = confirmSwitches(session, session.takeAnytimeAction(0, SALE))
    expect(response.interaction.playerIndex).toBe(1)
    const rejected = session.resolveChoice(1, 'buy')
    expect(rejected.ok).toBe(false)
    expect(rejected.interaction.playerIndex).toBe(1)
    expect(rejected.state.players[1]!.resources.food).toBe(1)
    response = session.takeAnytimeAction(1, 'exchange')
    expect(response.ok, response.error).toBe(true)
    const cooking = response.interaction.request.options.find((option) =>
      option.effectPreview?.kind === 'resourceExchange' && option.effectPreview.resourcesPaid?.sheep === 1)!
    response = session.resolveChoice(1, cooking.value)
    expect(response.ok, response.error).toBe(true)
    response = answer(session, response, 1, 'buy')
    response = answer(session, response, 2, 'decline')
    response = answer(session, response, 3, 'decline')
    response = confirmSwitches(session, response)
    expect(response.state.players[1]!.resources).toMatchObject({ food: 1, reed: 1, sheep: 0 })
    expect(response.state.players[0]!.resources).toMatchObject({ food: 5, reed: 1 })
  })

  it.each([0, 1])('suspends feeding with %i grain for a sale without prepaying other players', (grain) => {
    const session = setup()
    session.state.round = 4
    session.state.players[0]!.resources.food = 1
    session.state.players[0]!.resources.grain = grain
    for (const player of session.state.players) markAllWorkersUsed(session.state, player)
    session.loadState(session.state)
    let response = session.performRoundEnd()
    for (let step = 0; step < 12 && response.interaction.request.kind !== 'feed'; step++) {
      response = confirmSwitches(session, response)
      if (response.interaction.request.kind === 'feed') break
      response = session.resolveChoice(response.interaction.playerIndex, '__skip__')
      expect(response.ok, response.error).toBe(true)
    }
    expect(response.interaction.request.kind).toBe('feed')
    expect(response.state.players[1]!.resources.food).toBe(3)
    response = session.takeAnytimeAction(0, SALE)
    expect(response.ok, response.error).toBe(true)
    response = answer(session, response, 1, 'buy')
    response = answer(session, response, 2, 'decline')
    response = answer(session, response, 3, 'decline')
    response = confirmSwitches(session, response)
    expect(response.interaction.request.kind).toBe('feed')
    expect(response.interaction.playerIndex).toBe(0)
    expect(response.state.players[0]!.resources).toMatchObject({ food: 2, reed: 1, begging: 0 })
    response = session.resolveChoice(0, 'confirm', { selections: [] })
    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.resources).toMatchObject({ food: 0, reed: 1, begging: 1 })
    expect(response.state.players[1]!.resources.food).toBe(0)
    expect(response.state.players[1]!.resources.begging).toBe(3)
  })

  it('preserves the offered reed while allowing the seller to spend surplus reed', () => {
    const session = setup()
    session.state.players[0]!.occupationPlayed.push('C139_BasketmakersWife')
    let response = session.takeAnytimeAction(0, SALE)
    response = answer(session, response, 1, 'buy')
    response = answer(session, response, 2, 'buy')
    response = answer(session, response, 3, 'decline')
    response = confirmSwitches(session, response)
    expect(response.interaction.playerIndex).toBe(0)
    response = session.takeAnytimeAction(0, 'exchange')
    expect(response.ok, response.error).toBe(true)
    const trade = response.interaction.request.options.find((option) => option.sourceCard === 'C139_BasketmakersWife')!
    const index = trade.value.split(':')[1]
    const before = structuredClone(response.state.players)
    response = session.resolveChoice(0, `bulk:${index}=2`)
    expect(response.ok).toBe(false)
    expect(response.state.players).toEqual(before)
    expect(response.interaction.stateId).toBe('wait')
    response = session.resolveChoice(0, `bulk:${index}=1`)
    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.resources.reed).toBe(1)
    response = session.resolveChoice(0, response.state.players[1]!.id)
    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.resources).toMatchObject({ reed: 0, food: 7 })
  })

  it('restores public responses and completes the same sale after serialization', () => {
    const session = setup()
    const response = answer(session, session.takeAnytimeAction(0, SALE), 1, 'buy')
    const snapshot = serializeSessionSnapshot(session.state, session)
    const restored = new GameSession(rehydrateState(JSON.parse(JSON.stringify(snapshot))))
    let next = restored.getState()
    expect(next.state.players[0]!.cardStates[CARD_ID]?.extraData?.sale).toEqual(response.state.players[0]!.cardStates[CARD_ID]?.extraData?.sale)
    next = answer(restored, next, 2, 'decline')
    next = answer(restored, next, 3, 'decline')
    next = confirmSwitches(restored, next)
    expect(next.state.players[0]!.resources).toMatchObject({ reed: 1, food: 5 })
    expect(next.state.players[1]!.resources).toMatchObject({ reed: 1, food: 1 })
  })

  it('accepts the refreshed feed catalog after acquiring a cookery in a nested anytime flow', () => {
    const session = new GameSession(893161)
    session.state.round = 4
    for (const player of session.state.players) {
      player.minorHand = ['__test_placeholder__']
      player.occupationHand = ['__test_placeholder__']
      player.resources.food = 0
      markAllWorkersUsed(session.state, player)
    }
    const player = session.state.players[0]!
    const cardId = '__test_feed_cookery__'
    player.minorPlayed = [cardId]
    player.resources.clay = 2
    player.resources.grain = 1
    player.resources.vegetable = 2
    session.loadState(session.state)
    session.withCtx(() => requireActiveCardRegistry('feed catalog refresh').registerListener({
      id: cardId, cardIds: [cardId], actions: ['anytime'], phases: ['anytime'],
      handler: ({ player: owner }) => owner.improvements.includes('Major_Fireplace1') ? undefined : {
        flow: { type: 'leaf', actionId: 'improvement', sourceCard: cardId, params: { types: ['major'], allowedPurchases: ['Major_Fireplace1'] } },
      },
    }))
    let response = session.performRoundEnd()
    while (response.interaction.request.kind === 'choice') response = session.resolveChoice(response.interaction.playerIndex, '__skip__')
    expect(response.interaction.request.kind).toBe('feed')
    response = session.takeAnytimeAction(0, cardId)
    expect(response.ok, response.error).toBe(true)
    if (response.interaction.request.kind === 'choice') response = session.resolveChoice(0, 'Major_Fireplace1')
    expect(response.ok, response.error).toBe(true)
    expect(response.interaction.request.kind).toBe('feed')
    response = session.resolveChoice(0, 'confirm', { selections: [{ sourceId: 'Major_Fireplace1', exchangeIndex: 3, count: 2 }] })
    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.resources).toMatchObject({ vegetable: 0, food: 0, begging: 0 })
  })

  it('enforces resource commitments from another card without special-casing Reed Seller', () => {
    const session = new GameSession(893160, undefined, { deckIds: ['A', 'B', 'C', 'D', 'E'] })
    for (const player of session.state.players) {
      player.minorHand = ['__test_placeholder__']
      player.occupationHand = ['__test_placeholder__']
    }
    const player = session.state.players[0]!
    const cardId = '__test_resource_commitment__'
    player.minorPlayed = [cardId]
    player.occupationPlayed = ['C139_BasketmakersWife']
    player.resources.reed = 2
    session.withCtx(() => requireActiveCardRegistry('resource commitment test').loadImpl(cardId, {
      effect: { id: cardId, computeResourceCommitments: (_state, owner) => [{ playerId: owner.id, resources: { reed: 1 } }] },
    }))
    let response = session.takeAnytimeAction(0, 'exchange')
    expect(response.ok).toBe(true)
    const option = response.interaction.request.options.find((entry) => entry.sourceCard === 'C139_BasketmakersWife')!
    const index = option.value.split(':')[1]
    const before = structuredClone(response.state.players)
    response = session.resolveChoice(0, `bulk:${index}=2`)
    expect(response.ok).toBe(false)
    expect(response.state.players).toEqual(before)
    response = session.resolveChoice(0, `bulk:${index}=1`)
    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.resources.reed).toBe(1)
  })

  it('sells one reed for three food when every other player declines', () => {
    const session = setup()
    let response = session.takeAnytimeAction(0, SALE)
    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.resources).toMatchObject({ reed: 2, food: 3 })
    for (const index of [1, 2, 3]) response = answer(session, response, index, 'decline')
    response = confirmSwitches(session, response)
    expect(response.state.players[0]!.resources).toMatchObject({ reed: 1, food: 6 })
    expect(response.state.players.slice(1).map((player) => player.resources.food)).toEqual([3, 3, 3])
    expect(response.state.players[0]!.cardStates[CARD_ID]?.extraData?.sale).toBeUndefined()
    expect(response.state.log.some((entry) => JSON.stringify(entry.params).includes(CARD_ID))).toBe(true)
    expect(session.takeAnytimeAction(0, SALE).ok).toBe(true)
  })
})

describe('D159 Reed Seller structured hint', () => {
  const NAMES = ['小明', '小红', '小刚']
  const names = { p1: '小明', p2: '小红', p3: '小刚' }
  const BOUGHT = [{ playerId: 'p2' }, { text: ': 2 <FOOD>' }]
  const setupSale = (playerCount = 2, hayloft = false) => createWorkSession({
    options: { playerCount, playerNames: NAMES.slice(0, playerCount) },
    configure: (state) => {
      const [seller, ...buyers] = state.players
      for (const player of state.players) {
        player.minorHand = ['__test_placeholder__']
        player.occupationHand = ['__test_placeholder__']
        player.cardStates = {}
      }
      seller!.occupationPlayed = [CARD_ID]
      Object.assign(seller!.resources, { reed: 1, food: 0 })
      for (const buyer of buyers) Object.assign(buyer.resources, { reed: 0, food: 2 })
      if (hayloft) {
        seller!.minorPlayed = ['B021_HayloftBarn']
        seller!.cardStates = { B021_HayloftBarn: { infobox: '4 Food', extraData: { foodCount: 4 } } }
      }
    },
  })
  const presentation = (session: GameSession) => session.buildSyncPayload(session.getState(), ['p1']).state.players[0]!.cardStatePresentation
  const hint = (session: GameSession) => {
    const { infobox, infoboxParts } = presentation(session)[CARD_ID] ?? {}
    return { infobox, infoboxParts }
  }
  const CLEARED = { infobox: '', infoboxParts: undefined }
  const infoboxEvents = (response: SessionResponse) => response.state.events.flatMap((event) => event.type === 'card.infoboxChanged' ? [event] : [])
  const infoboxLog = (response: SessionResponse) => response.state.log.filter((entry) => entry.key === 'log.cardInfoboxChanged')
  const shownLog = (response: SessionResponse) => infoboxLog(response).map((entry) => resolveLogPlayerNames(entry, names).params!.text)
  const goods = (response: SessionResponse) => response.state.players.map(({ resources }) => [resources.reed, resources.food])
  const points = (response: SessionResponse) => response.scores!.map(({ total }) => total)
  const expectNoNames = (value: unknown) => {
    for (const name of NAMES) expect(JSON.stringify(value)).not.toContain(name)
  }
  const saveOf = (session: GameSession) => JSON.parse(JSON.stringify(serializeSessionSnapshot(session.state, session)))

  it('records a two-player purchase by player id, shows the name, and clears the hint', () => {
    const session = setupSale()
    const before = points(session.getState())
    let response = session.takeAnytimeAction(0, SALE)
    expect(response.ok, response.error).toBe(true)
    response = confirmSwitches(session, response)
    expect(response.interaction).toMatchObject({ stateId: 'wait', playerIndex: 1, sourceCard: CARD_ID })
    expect(hint(session)).toEqual(CLEARED)
    expect([infoboxEvents(response), infoboxLog(response)]).toEqual([[], []])
    expect(goods(response)).toEqual([[1, 0], [0, 2]])
    expect(points(response)).toEqual(before)

    response = confirmSwitches(session, session.resolveChoice(1, 'buy'))
    expect(response.ok, response.error).toBe(true)
    expect(response.interaction).toMatchObject({ stateId: 'idle' })
    const [event] = infoboxEvents(response)
    expect(event).toMatchObject({ text: '', targetPlayerId: 'p1', trigger: { infoboxParts: BOUGHT } })
    expect(infoboxLog(response).map(({ params }) => params)).toEqual([{ cardId: CARD_ID, text: '', textParts: BOUGHT }])
    expect(shownLog(response)).toEqual(['小红: 2 <FOOD>'])
    expect(goods(response)).toEqual([[0, 2], [1, 0]])
    expect(hint(session)).toEqual(CLEARED)
    expect(session.state.players[0]!.cardStates[CARD_ID]).not.toHaveProperty('infoboxParts')
    expect(points(response)).toEqual(before)
    const saved = saveOf(session)
    expectNoNames([saved.state.players[0].cardStates, saved.state.events, infoboxLog(response)])
  })

  it('shows answers on the card while the sale waits for another player', () => {
    const session = setupSale(3)
    let response = answer(session, session.takeAnytimeAction(0, SALE), 1, 'buy')
    expect(hint(session)).toEqual({ infobox: undefined, infoboxParts: BOUGHT })
    expect(cardInfoboxText(hint(session), names)).toBe('小红: 2 <FOOD>')
    const saved = saveOf(session)
    expectNoNames([saved.state.players[0].cardStates, saved.frame.players[0].cardStatePresentation, saved.state.events, infoboxLog(response)])
    response = answer(session, response, 2, 'buy')
    expect(cardInfoboxText(hint(session), names)).toBe('小红: 2 <FOOD>; 小刚: 2 <FOOD>')
    response = confirmSwitches(session, response)
    expect(response.interaction).toMatchObject({ stateId: 'wait', playerIndex: 0 })
    response = session.resolveChoice(0, 'p3')
    expect(response.ok, response.error).toBe(true)
    expect(goods(response)).toEqual([[0, 2], [0, 2], [1, 0]])
    expect(hint(session)).toEqual(CLEARED)
    expect(shownLog(response).sort()).toEqual(['小红: 2 <FOOD>', '小红: 2 <FOOD>; 小刚: 2 <FOOD>'])
  })

  it('shows a refusal and pays the seller from the supply', () => {
    const session = setupSale()
    const before = points(session.getState())
    confirmSwitches(session, session.takeAnytimeAction(0, SALE))
    const response = confirmSwitches(session, session.resolveChoice(1, 'decline'))
    expect(response.interaction).toMatchObject({ stateId: 'idle' })
    expect(shownLog(response)).toEqual(['小红: —'])
    expect(goods(response)).toEqual([[0, 3], [0, 2]])
    expect(hint(session)).toEqual(CLEARED)
    expect(points(response)).toEqual(before)
  })

  it('restores the hint on undo and after saving in the middle of a sale', () => {
    let session = setupSale(3)
    answer(session, session.takeAnytimeAction(0, SALE), 1, 'buy')
    session = new GameSession(rehydrateState(saveOf(session)))
    let response = session.getState()
    expect(hint(session)).toEqual({ infobox: undefined, infoboxParts: BOUGHT })
    expect(infoboxEvents(response)).toHaveLength(1)
    expect(shownLog(response)).toEqual(['小红: 2 <FOOD>'])
    for (let step = 0; step < 3 && infoboxEvents(response).length > 0; step++) {
      response = session.undoStep()
      expect(response.ok, response.error).toBe(true)
    }
    expect(response.interaction).toMatchObject({ stateId: 'wait', playerIndex: 1, sourceCard: CARD_ID })
    expect(hint(session)).toEqual(CLEARED)
    expect([infoboxEvents(response), infoboxLog(response)]).toEqual([[], []])
    expect(response.state.publicEventArchive.at(-1)).toMatchObject({ type: 'publicEvents.canceled' })
    expectNoNames(response.state.publicEventArchive)
    response = answer(session, response, 1, 'decline')
    expect(cardInfoboxText(hint(session), names)).toBe('小红: —')
    response = confirmSwitches(session, answer(session, response, 2, 'buy'))
    expect(goods(response)).toEqual([[0, 2], [0, 2], [1, 0]])
  })

  it('continues a retained sale that stored its hint as plain text', () => {
    const saving = setupSale(3)
    answer(saving, saving.takeAnytimeAction(0, SALE), 1, 'buy')
    const saved = saveOf(saving)
    const plain = '小红: 2 <FOOD>'
    saved.state.players[0].cardStates[CARD_ID].infobox = plain
    delete saved.state.players[0].cardStates[CARD_ID].infoboxParts
    for (const event of saved.state.events) if (event.type === 'card.infoboxChanged') { event.text = plain; delete event.trigger }
    const session = new GameSession(rehydrateState(saved))
    expect(hint(session)).toEqual({ infobox: plain, infoboxParts: undefined })
    let response = answer(session, session.getState(), 2, 'decline')
    expect(infoboxEvents(response).map((event) => eventInfoboxText(event, names)).sort())
      .toEqual([plain, '小红: 2 <FOOD>; 小刚: —'])
    response = confirmSwitches(session, response)
    expect(goods(response)).toEqual([[0, 2], [1, 0], [0, 2]])
    expect(hint(session)).toEqual(CLEARED)
  })

  it('leaves plain text on other cards alone', () => {
    const session = setupSale(3, true)
    const hayloft = () => session.state.players[0]!.cardStates.B021_HayloftBarn
    const before = structuredClone(hayloft())
    const response = answer(session, session.takeAnytimeAction(0, SALE), 1, 'decline')
    expect(response.ok, response.error).toBe(true)
    expect(hayloft()).toEqual(before)
    expect(presentation(session).B021_HayloftBarn).toMatchObject({ infobox: '4 Food' })
    expect(presentation(session).B021_HayloftBarn).not.toHaveProperty('infoboxParts')
  })
})

describe('D159 Reed Seller handoff source across sales (#2202)', () => {
  const declineAll = (session: GameSession, initial: SessionResponse) => {
    let response = answer(session, initial, 1, 'decline')
    response = answer(session, response, 2, 'decline')
    response = answer(session, response, 3, 'decline')
    return confirmSwitches(session, response)
  }

  const expectSwitchFromSeller = (response: SessionResponse) => {
    expect(response.ok, response.error).toBe(true)
    expect(response.interaction.request).toMatchObject({ kind: 'confirm-player-switch', fromPlayerIndex: 0, toPlayerIndex: 1 })
    expect(response.interaction.playerIndex).toBe(0)
    return response
  }

  const twoSaleSetup = () => {
    const session = setup()
    session.state.players[0]!.resources.reed = 3
    return session
  }

  it('asks the seller to hand over again when the seller starts a second sale', () => {
    const session = twoSaleSetup()
    let response = declineAll(session, expectSwitchFromSeller(session.takeAnytimeAction(0, SALE)))
    expect(response.interaction.request.kind).toBe('confirm-next-player')
    expect(response.interaction.playerIndex).toBe(0)
    expect(response.state.players[0]!.resources).toMatchObject({ reed: 2, food: 6 })
    response = session.takeAnytimeAction(0, SALE)
    expectSwitchFromSeller(response)
    expect(session.resolveChoice(3, 'confirm').ok).toBe(false)
    expect(response.interaction.allowedCommands).toContain('undoStep')
    response = session.undoStep()
    expect(response.ok, response.error).toBe(true)
    expect(response.interaction.request.kind).toBe('confirm-next-player')
    expect(response.interaction.playerIndex).toBe(0)
    expect(response.state.players[0]!.resources).toMatchObject({ reed: 2, food: 6 })
  })

  it('settles a purchase in the second sale as before', () => {
    const session = twoSaleSetup()
    declineAll(session, session.takeAnytimeAction(0, SALE))
    let response = session.takeAnytimeAction(0, SALE)
    expectSwitchFromSeller(response)
    response = answer(session, response, 1, 'decline')
    response = answer(session, response, 2, 'buy')
    response = answer(session, response, 3, 'decline')
    response = confirmSwitches(session, response)
    expect(response.interaction.request.kind).toBe('confirm-next-player')
    expect(response.state.players[0]!.resources).toMatchObject({ reed: 1, food: 8 })
    expect(response.state.players[2]!.resources).toMatchObject({ reed: 1, food: 1 })
  })

  it('keeps a later own anytime prompt with the seller after a sale', () => {
    const session = twoSaleSetup()
    const cardId = '__test_own_anytime_prompt__'
    const seller = session.state.players[0]!
    seller.minorPlayed = [cardId]
    seller.resources.clay = 3
    session.withCtx(() => requireActiveCardRegistry('own anytime prompt').registerListener({
      id: cardId, cardIds: [cardId], actions: ['anytime'], phases: ['anytime'],
      handler: () => ({
        flow: { type: 'leaf', actionId: 'improvement', sourceCard: cardId, params: { types: ['major'], allowedPurchases: ['Major_Fireplace1', 'Major_Fireplace2'] } },
      }),
    }))
    declineAll(session, session.takeAnytimeAction(0, SALE))
    const response = session.takeAnytimeAction(0, cardId)
    expect(response.ok, response.error).toBe(true)
    expect(response.interaction.request.kind).not.toBe('confirm-player-switch')
    expect(response.interaction.playerIndex).toBe(0)
  })

  it('asks the seller to hand over when the second sale interrupts its own action', () => {
    const session = new GameSession(893159, undefined, { playerCount: 4 })
    for (const player of session.state.players) {
      player.minorHand = ['__test_placeholder__']
      player.occupationHand = ['__test_placeholder__']
      player.resources.food = 3
    }
    session.state.players[0]!.occupationPlayed = [CARD_ID]
    session.state.players[0]!.occupationHand = ['C087_Mason', 'C088_CarpentersApprentice']
    session.state.players[0]!.resources.reed = 3
    session.state.roundPhase = 'work'
    session.loadState(session.state)
    let response = session.takeAction(0, 'lessons')
    expect(response.interaction.playerIndex).toBe(0)
    expect(response.interaction.request.kind).toBe('choice')
    response = declineAll(session, expectSwitchFromSeller(session.takeAnytimeAction(0, SALE)))
    expect(response.interaction.request.kind).toBe('choice')
    expect(response.interaction.playerIndex).toBe(0)
    expectSwitchFromSeller(session.takeAnytimeAction(0, SALE))
  })

  it('asks the seller to hand over when the second sale interrupts feeding', () => {
    const session = twoSaleSetup()
    session.state.round = 4
    for (const player of session.state.players) markAllWorkersUsed(session.state, player)
    session.loadState(session.state)
    let response = session.performRoundEnd()
    for (let step = 0; step < 12 && response.interaction.request.kind !== 'feed'; step++) {
      response = confirmSwitches(session, response)
      if (response.interaction.request.kind === 'feed') break
      response = session.resolveChoice(response.interaction.playerIndex, '__skip__')
    }
    expect(response.interaction.request.kind).toBe('feed')
    expect(response.interaction.playerIndex).toBe(0)
    response = declineAll(session, expectSwitchFromSeller(session.takeAnytimeAction(0, SALE)))
    expect(response.interaction.request.kind).toBe('feed')
    expect(response.interaction.playerIndex).toBe(0)
    expectSwitchFromSeller(session.takeAnytimeAction(0, SALE))
  })

  it('asks the seller to hand over when the second sale interrupts animal placement', () => {
    const session = new GameSession(893159, undefined, { playerCount: 4 })
    for (const player of session.state.players) {
      player.minorHand = ['__test_placeholder__']
      player.occupationHand = ['__test_placeholder__']
      player.resources.food = 3
    }
    session.state.players[0]!.occupationPlayed = [CARD_ID]
    session.state.players[0]!.resources.reed = 3
    session.state.roundPhase = 'work'
    session.state.round = 1
    session.state.roundActionOrder = session.state.roundActionOrder.map(() => null)
    session.state.roundActionOrder[0] = 'sheep-market'
    session.loadState(session.state)
    let response = session.takeAction(0, 'sheep-market')
    expect(response.interaction.request.kind).toBe('animal-reorg')
    expect(response.interaction.playerIndex).toBe(0)
    response = declineAll(session, expectSwitchFromSeller(session.takeAnytimeAction(0, SALE)))
    expect(response.interaction.request.kind).toBe('animal-reorg')
    expect(response.interaction.playerIndex).toBe(0)
    expectSwitchFromSeller(session.takeAnytimeAction(0, SALE))
  })

  it('asks the seller to hand over for a second sale after restoring between sales', () => {
    const session = twoSaleSetup()
    declineAll(session, session.takeAnytimeAction(0, SALE))
    const restored = new GameSession(rehydrateState(JSON.parse(JSON.stringify(serializeSessionSnapshot(session.state, session)))))
    expect(restored.getState().interaction.request.kind).toBe('confirm-next-player')
    expectSwitchFromSeller(restored.takeAnytimeAction(0, SALE))
  })

  it('continues a retained second sale paused at the confirmation from the last responder', () => {
    const session = twoSaleSetup()
    declineAll(session, session.takeAnytimeAction(0, SALE))
    const legacy = vi.spyOn(EngineStack.prototype, 'recordVisiblePlayer').mockImplementation(() => {})
    const paused = session.takeAnytimeAction(0, SALE)
    legacy.mockRestore()
    expect(paused.interaction.request).toMatchObject({ kind: 'confirm-player-switch', fromPlayerIndex: 3, toPlayerIndex: 1 })
    const restored = new GameSession(rehydrateState(JSON.parse(JSON.stringify(serializeSessionSnapshot(session.state, session)))))
    let response = restored.getState()
    expect(response.interaction.playerIndex).toBe(3)
    response = restored.resolveChoice(3, 'confirm')
    expect(response.ok, response.error).toBe(true)
    response = answer(restored, response, 1, 'buy')
    response = answer(restored, response, 2, 'decline')
    response = answer(restored, response, 3, 'decline')
    response = confirmSwitches(restored, response)
    expect(response.interaction.request.kind).toBe('confirm-next-player')
    expect(response.interaction.playerIndex).toBe(0)
    expect(response.state.players[0]!.resources).toMatchObject({ reed: 1, food: 8 })
    expect(response.state.players[1]!.resources).toMatchObject({ reed: 1, food: 1 })
    expectSwitchFromSeller(restored.takeAnytimeAction(0, SALE))
  })
})
