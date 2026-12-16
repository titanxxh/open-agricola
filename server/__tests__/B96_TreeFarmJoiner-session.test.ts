import { createWorkSession } from './_helpers/session-fixtures'
import { type SessionResponse } from '../game/authoritative-session'
import { setWorkersAtHome } from '../../shared/domain/player'
import { stabilizeRandomHands } from './_helpers/stabilize-random-hands'
import { confirmNextPlayer, confirmPlayerSwitch } from './_helpers/pending-confirms'
import '../../shared/cards/B/B096_TreeFarmJoiner'
import '../../shared/cards/B/B004_WoodPile'

import { describe, expect, it, afterEach } from 'vitest'
import type { GameSession } from '../game/authoritative-session'
import { markAllWorkersUsed, setActiveWorkerCount } from '../../shared/domain/player'
import assert from 'node:assert/strict'
import * as audit26Delayed from './_helpers/audit/ae-negative-26-delayed'

const CARD_ID = 'B096_TreeFarmJoiner'
const MINOR_ID = 'B004_WoodPile'

describe('B96 Tree Farm Joiner session', () => {
  const setup = () => {
    const session = createWorkSession({ seed: 42 })
    const state = session.getState().state
    state.players = state.players.slice(0, 2)
    state.round = 2
    state.players.forEach((player) => {
      markAllWorkersUsed(state, player)
      setActiveWorkerCount(player, 1)
      player.minorHand = ['__test_placeholder__']
      player.occupationHand = ['__test_placeholder__']
    })

    const playerA = state.players[0]!
    const playerB = state.players[1]!
    playerA.startPlayer = true
    playerA.occupationPlayed.push(CARD_ID)
    playerA.minorHand = [MINOR_ID]
    setActiveWorkerCount(playerB, 0)
    state.futureMeeples = [{
      id: 'b96-future-wood',
      cardId: CARD_ID,
      playerId: playerA.id,
      round: 3,
      actionId: null,
      resources: { wood: 1 },
    }]

    session.loadState(state)
    return session
  }

  it('offers a card-local optional minor improvement after future wood receive', () => {
    const session = setup()

    const resp = session.performRoundEnd()

    expect(resp.state.players[0]!.resources.wood).toBe(1)
    expect(resp.interaction.stateId).toBe('wait')
    expect(resp.interaction.stateId === 'wait' ? resp.interaction.promptKey : undefined)
      .toBe('ui.interactionOptionalAction')
    expect(resp.interaction.stateId === 'wait' ? resp.interaction.sourceCard : undefined)
      .toBe(CARD_ID)
  })
})

describe('B096 Tree Farm Joiner parity', () => {
  const CARD_ID = 'B096_TreeFarmJoiner'

  const MINOR_ID = 'B004_WoodPile'

  const FILLER = '__test_placeholder__'

  const setup = ({ round, withMinor = false }: { round: number; withMinor?: boolean }) => {
    const session = createWorkSession({ seed: 6096 + round, options: { playerCount: 2 } })
    const state = session.getState().state
    stabilizeRandomHands(state.players)
    state.currentPlayerIndex = 0
    state.round = round
    state.roundPhase = 'work'
    state.actionSpaces.forEach((space) => { space.takenBy = [] })
    state.players.forEach((player, index) => {
      setWorkersAtHome(state, player, index === 0 ? 2 : 0)
      player.minorHand = [FILLER]
      player.occupationHand = [FILLER]
      player.minorPlayed = []
      player.occupationPlayed = []
      player.cardStates = {}
      player.resources.food = 20
      player.resources.wood = 0
    })
    const owner = state.players[0]!
    owner.startPlayer = true
    owner.occupationHand = [CARD_ID]
    owner.minorHand = withMinor ? [MINOR_ID] : [FILLER]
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

  const futureWoodRounds = (response: SessionResponse) => response.state.futureMeeples
    .filter((entry) => entry.cardId === CARD_ID && (entry.resources.wood ?? 0) > 0)
    .map((entry) => entry.round)
    .sort((left, right) => left - right)

  const reachFutureMinor = (session: GameSession) => {
    const state = session.getState().state
    state.players.forEach((player) => markAllWorkersUsed(state, player))
    session.loadState(state)
    let response = session.performRoundEnd()
    for (let remaining = 20; remaining > 0 && response.interaction.stateId === 'wait'; remaining -= 1) {
      if (response.interaction.sourceCard === CARD_ID) return response
      if (response.interaction.request.kind === 'feed') {
        response = session.resolveChoice(response.interaction.playerIndex, 'confirm', { selections: [] })
        continue
      }
      if (response.interaction.request.kind === 'animal-reorg') {
        response = session.resolveChoice(response.interaction.playerIndex, 'confirm', [])
        continue
      }
      if (response.interaction.request.kind === 'confirm-next-player') {
        response = confirmNextPlayer(session)
        continue
      }
      if (response.interaction.request.kind === 'confirm-player-switch') {
        response = confirmPlayerSwitch(session)
        continue
      }
      if (response.interaction.request.options?.some((option) => option.value === '__skip__')) {
        response = session.resolveChoice(response.interaction.playerIndex, '__skip__')
        continue
      }
      throw new Error(`unexpected round-end interaction ${JSON.stringify(response.interaction)}`)
    }
    return response
  }

  for (const { scenario, round, expected } of [
    { scenario: 'S1', round: 4, expected: [5, 7] },
    { scenario: 'S2', round: 5, expected: [7, 9] },
    { scenario: 'S3', round: 12, expected: [13] },
    { scenario: 'S4a', round: 13, expected: [] },
    { scenario: 'S4b', round: 14, expected: [] },
  ]) {
    it(`B096 ${scenario}: playing in round ${round} schedules wood on reachable next odd rounds`, () => {
      const response = playOccupation(setup({ round }))

      expect(response.ok, response.error).toBe(true)
      expect(response.state.players[0]!.occupationPlayed).toContain(CARD_ID)
      expect(futureWoodRounds(response)).toEqual(expected)
    })
  }

  it('B096 S5: receiving scheduled wood can immediately play a passing minor improvement', () => {
    const session = setup({ round: 4, withMinor: true })
    playOccupation(session)

    let response = reachFutureMinor(session)
    expect(response.state.round).toBe(5)
    expect(response.state.players[0]!.resources.wood).toBe(1)
    expect(futureWoodRounds(response)).toEqual([7])
    expect(response.interaction).toMatchObject({ stateId: 'wait', sourceCard: CARD_ID })
    for (let remaining = 4; remaining > 0 && response.interaction.stateId === 'wait'; remaining -= 1) {
      const card = options(response).find((option) => option.value === MINOR_ID)
      if (card) {
        response = session.resolveChoice(response.interaction.playerIndex, card.value)
        break
      }
      const accept = options(response).find((option) => option.value !== '__skip__')
      expect(accept, JSON.stringify(response.interaction)).toBeDefined()
      response = session.resolveChoice(response.interaction.playerIndex, accept!.value)
    }

    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.minorHand).not.toContain(MINOR_ID)
    expect(response.state.players[0]!.minorPlayed).not.toContain(MINOR_ID)
    expect(response.state.players[1]!.minorHand).toContain(MINOR_ID)
  })

  it('B096 S6: declining the immediate minor action keeps both the wood and the minor in hand', () => {
    const session = setup({ round: 4, withMinor: true })
    playOccupation(session)

    const offered = reachFutureMinor(session)
    expect(options(offered).some((option) => option.value === '__skip__')).toBe(true)
    const response = session.resolveChoice(offered.interaction.playerIndex, '__skip__')

    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.resources.wood).toBe(1)
    expect(response.state.players[0]!.minorHand).toContain(MINOR_ID)
    expect(response.state.players[1]!.minorHand).not.toContain(MINOR_ID)
  })
})

describe('ae-negative-26-delayed', () => {
  const { JOIN, sessions, save, ok, finish, make, lesson, future, nextRound } = audit26Delayed
  afterEach(()=>sessions.splice(0).forEach(s=>s.dispose()))
  it('B096 N1 actual first Lessons schedules exactly the next two odd rounds with one wood each and truncates at round fourteen',()=>{for(const[round,rounds]of[[8,[9,11]],[9,[11,13]],[12,[13]],[14,[]]]as const){const s=make(JOIN,100,round),a=lesson(s,JOIN),r=finish(s,a.chosen,false);assert.deepEqual(future(r,JOIN),rounds.map(round=>({round,resources:{wood:1}})));assert.equal(r.state.players[0]!.resources.wood,4);save(`B096-N1-${round}`,{a,r})}})
  it('B096 N2 natural odd round delivery grants one wood then optional minor purchase pays printed reed without a person',()=>{const s=make(JOIN),a=lesson(s,JOIN),r=finish(s,a.chosen,false),pending=nextRound(s,9);let p=pending;for(let n=0;n<8;n++){assert.ok(p.interaction.stateId==='wait'&&p.interaction.request.kind==='choice');const target=p.interaction.request.options.find(o=>o.value==='A056_Basket');if(target){assert.ok(!p.interaction.request.options.some(o=>o.value.startsWith('Major_')),JSON.stringify(p.interaction));const bought=finish(s,ok(s.resolveChoice(0,target.value)),false);assert.ok(bought.state.players[0]!.minorPlayed.includes('A056_Basket'));assert.equal(bought.state.players[0]!.resources.reed,p.state.players[0]!.resources.reed-1);assert.equal(future(bought,JOIN).length,1);save('B096-N2',{a,r,pending,p,bought});return}const o=p.interaction.request.options.find(o=>o.value!=='__skip__'&&o.value!=='__done__');assert.ok(o);p=ok(s.resolveChoice(0,o.value))}assert.fail('Minor menu not reached')})
  it('B096 N3 declining actual scheduled minor preserves hand and remaining scheduled wood',()=>{const s=make(JOIN),a=lesson(s,JOIN),r=finish(s,a.chosen,false),pending=nextRound(s,9),after=finish(s,pending,false);assert.ok(after.state.players[0]!.minorHand.includes('A056_Basket'));assert.equal(future(after,JOIN).length,1);save('B096-N3',{a,r,pending,after})})
  it('B096 N4 whole Lessons undo removes future wood while unrelated action with card in hand creates no schedule',()=>{const s=make(JOIN),a=lesson(s,JOIN),r=finish(s,a.chosen,false),undone=ok(s.undoAction());assert.equal(future(undone,JOIN).length,0);assert.ok(undone.state.players[0]!.occupationHand.includes(JOIN));const after=finish(s,ok(s.takeAction(0,'grain-seeds')),false);assert.equal(future(after,JOIN).length,0);save('B096-N4',{a,r,undone,after})})
})

describe('B096 Tree Farm Joiner grants a real Minor Improvement action', () => {
  const PACKAGING_ARTIST = 'C140_PackagingArtist'
  const SCHOLAR = 'B097_Scholar'
  const sessions: GameSession[] = []
  afterEach(() => sessions.splice(0).forEach((session) => session.dispose()))

  const roundStart = (occupations: string[], scheduleWood: boolean) => {
    const session = createWorkSession({ seed: 42, options: { playerCount: 2 }, configure: (state) => {
      state.round = 2
      state.players.forEach((player) => markAllWorkersUsed(state, player))
      const owner = state.players[0]!
      owner.occupationPlayed = occupations
      owner.houseType = 'stone'
      owner.improvements = ['Major_Fireplace1']
      owner.minorHand = [MINOR_ID]
      Object.assign(owner.resources, { grain: 1, food: 0, wood: 0, clay: 0, reed: 0, stone: 0 })
      state.futureMeeples = scheduleWood
        ? [{ id: 'b96-future-wood', cardId: CARD_ID, playerId: owner.id, round: 3, actionId: null, resources: { wood: 1 } }]
        : []
    } })
    sessions.push(session)
    const start = session.performRoundEnd()
    expect(start.ok, start.error).toBe(true)
    return { session, start }
  }

  const walkToBakeOffer = (session: GameSession, response: SessionResponse) => {
    let current = response
    for (let step = 0; step < 6 && current.interaction.stateId === 'wait'; step++) {
      const options = current.interaction.request.options ?? []
      const bake = options.find((option) => option.sourceCard === PACKAGING_ARTIST)
      if (bake) return { current, bake }
      const next = options.find((option) => !option.disabled && option.value !== '__skip__')
      if (!next) break
      current = session.resolveChoice(current.interaction.playerIndex, next.value)
      expect(current.ok, current.error).toBe(true)
    }
    return { current, bake: undefined }
  }

  it('positive: Packaging Artist can bake instead of the Tree Farm Joiner Minor Improvement action', () => {
    const { session, start } = roundStart([CARD_ID, PACKAGING_ARTIST], true)
    expect(start.state.players[0]!.resources.wood).toBe(1)
    const { current, bake } = walkToBakeOffer(session, start)
    expect(bake, JSON.stringify(current.interaction)).toBeDefined()
    expect(bake!.labelKey).toBe('actions.bake-bread.name')
    const rates = session.resolveChoice(0, bake!.value)
    expect(rates.ok, rates.error).toBe(true)
    const baked = session.resolveChoice(0, 'Major_Fireplace1')
    expect(baked.ok, baked.error).toBe(true)
    const owner = baked.state.players[0]!
    expect(owner.resources).toMatchObject({ grain: 0, food: 2, wood: 1 })
    expect(owner.minorHand).toContain(MINOR_ID)
  })

  it('negative: a minor played directly with Scholar still offers no Packaging Artist bake', () => {
    const { session, start } = roundStart([SCHOLAR, PACKAGING_ARTIST], false)
    expect(start.interaction.stateId === 'wait' && start.interaction.sourceCard).toBe(SCHOLAR)
    const { current, bake } = walkToBakeOffer(session, start)
    expect(bake, JSON.stringify(current.interaction)).toBeUndefined()
    const owner = current.state.players[0]!
    expect(owner.resources).toMatchObject({ grain: 1, food: 0 })
  })
})
