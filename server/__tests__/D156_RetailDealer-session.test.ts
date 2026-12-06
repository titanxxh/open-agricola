import { describe, expect, it, afterEach } from 'vitest'
import { GameSession } from '../game/authoritative-session'
import { stabilizeRandomHands } from './_helpers/stabilize-random-hands'
import { readCardExtraData } from '../../shared/cards/helpers/card-state'
import { setWorkersAtHome } from '../../shared/domain/player'
import { confirmNextPlayer } from './_helpers/pending-confirms'

import '../../shared/cards/D/D156_RetailDealer'
import assert from 'node:assert/strict'
import * as audit56Purchase from './_helpers/audit/ae-negative-56-purchase'

describe('D156_RetailDealer session', () => {
  const setup = () => {
    const session = new GameSession(undefined, undefined, { playerCount: 4 })
    stabilizeRandomHands(session.state.players)
    const state = session.getState().state
    state.currentPlayerIndex = 0
    state.round = 1

    const player = state.players[0]!
    player.occupationPlayed.push('D156_RetailDealer')
    if (!player.cardStates) player.cardStates = {}
    player.cardStates['D156_RetailDealer'] = {
      extraData: { remaining: 3 },
    }
    state.players.slice(2).forEach((extraPlayer) => setWorkersAtHome(state, extraPlayer, 0))

    session.loadState(state)
    return session
  }

  it('initial remaining counter is 3', () => {
    const session = setup()
    const state = session.getState().state
    const remaining = readCardExtraData<number>(
      state.players[0]!, 'D156_RetailDealer', 'remaining',
    )
    expect(remaining).toBe(3)
  })

  it('using resource-market-4 gives extra grain and food from card', () => {
    const session = setup()
    const state = session.getState().state
    const p0 = state.players[0]!
    const initialGrain = p0.resources.grain
    const initialFood = p0.resources.food
    session.loadState(state)

    const resp = session.takeAction(0, 'resource-market-4')
    expect(resp.ok).toBe(true)

    const p = resp.state.players[0]!
    expect(p.resources.grain).toBe(initialGrain + 1)
    expect(p.resources.food).toBe(initialFood + 1 + 1)

    const remaining = readCardExtraData<number>(
      p, 'D156_RetailDealer', 'remaining',
    )
    expect(remaining).toBe(2)
  })

  it('counter decrements each use until exhausted', () => {
    const session = setup()

    let resp = session.takeAction(0, 'resource-market-4')
    expect(resp.ok).toBe(true)
    let remaining = readCardExtraData<number>(
      resp.state.players[0]!, 'D156_RetailDealer', 'remaining',
    )
    expect(remaining).toBe(2)

    resp = confirmNextPlayer(session)
    resp = session.takeAction(1, 'grain-seeds')
    if (resp.interaction.stateId === 'wait') {
      resp = session.resolveChoice(1, '__skip__')
    }
    resp = confirmNextPlayer(session)

    const state2 = session.getState().state
    const rm = state2.actionSpaces.find(s => s.id === 'resource-market-4')
    if (rm) rm.takenBy = []
    session.loadState(state2)

    resp = session.takeAction(0, 'resource-market-4')
    expect(resp.ok).toBe(true)
    remaining = readCardExtraData<number>(
      resp.state.players[0]!, 'D156_RetailDealer', 'remaining',
    )
    expect(remaining).toBe(1)

    resp = confirmNextPlayer(session)
    resp = session.takeAction(1, 'farmland')
    const tile = resp.interaction.stateId === 'wait'
      && resp.interaction.request.kind === 'farm-select'
      && resp.interaction.request.farm.farmType === 'plow'
      ? resp.interaction.request.farm.selectableTiles[0]
      : undefined
    if (tile) resp = session.commitSelectionChoice(1, { tile })
    resp = confirmNextPlayer(session)

    const state3 = session.getState().state
    const rm3 = state3.actionSpaces.find(s => s.id === 'resource-market-4')
    if (rm3) rm3.takenBy = []
    session.loadState(state3)

    resp = session.takeAction(0, 'resource-market-4')
    expect(resp.ok).toBe(true)
    remaining = readCardExtraData<number>(
      resp.state.players[0]!, 'D156_RetailDealer', 'remaining',
    )
    expect(remaining).toBe(0)
  })

  it('no bonus when counter is zero', () => {
    const session = setup()
    const state = session.getState().state
    state.players[0]!.cardStates!['D156_RetailDealer']!.extraData!.remaining = 0
    const initialGrain = state.players[0]!.resources.grain
    const initialFood = state.players[0]!.resources.food
    session.loadState(state)

    const resp = session.takeAction(0, 'resource-market-4')
    expect(resp.ok).toBe(true)

    const p = resp.state.players[0]!
    expect(p.resources.grain).toBe(initialGrain)
    expect(p.resources.food).toBe(initialFood + 1)
  })

  it('other action spaces do not trigger bonus', () => {
    const session = setup()
    const state = session.getState().state
    session.loadState(state)

    const resp = session.takeAction(0, 'farmland')
    expect(resp.ok).toBe(true)

    const remaining = readCardExtraData<number>(
      resp.state.players[0]!, 'D156_RetailDealer', 'remaining',
    )
    expect(remaining).toBe(3)
  })
})

describe('ae-negative-56-purchase', () => {
  const { sessions, ok, save, make, finish, play, transition, cycle } = audit56Purchase
  afterEach(() => sessions.splice(0).forEach(session => session.dispose()))
  it('D156 N1 real purchase creates three finite grain-food pairs and four actual market visits consume exactly three rewards then only base goods',()=>{const s=make('D156_RetailDealer',undefined,false,5),purchased=finish(s,play(s,'D156_RetailDealer'));assert.equal(purchased.state.players[0]!.resources.grain,0);assert.equal(purchased.state.players[0]!.cardStates.D156_RetailDealer?.extraData?.remaining,3);cycle(s);for(const[index,round]of[[0,5],[1,6],[2,7],[3,8]]){if(index!>0)transition(s,round!);const before=ok(s.getState()),r=finish(s,ok(s.takeAction(0,'resource-market-4')));assert.equal(r.state.players[0]!.resources.grain-before.state.players[0]!.resources.grain,index!<3?1:0);assert.equal(r.state.players[0]!.resources.food-before.state.players[0]!.resources.food,index!<3?2:1);assert.equal(r.state.players[0]!.cardStates.D156_RetailDealer?.extraData?.remaining,Math.max(0,2-index!));save(`D156-N1-${index}`,{purchased,before,r})}})
  it('D156 N2 card-only-in-hand unrelated owner action and actual opponent market cannot grant an owner pair',()=>{for(const mode of['hand','unrelated','opponent']){const actor=mode==='opponent'?1:0,s=make('D156_RetailDealer',st=>{st.currentPlayerIndex=actor;st.players[0]!.cardStates.D156_RetailDealer={extraData:{remaining:3}}},mode!=='hand',14),r=finish(s,ok(s.takeAction(actor,mode==='unrelated'?'grain-seeds':'resource-market-4')));assert.equal(r.state.players[0]!.resources.grain,mode==='unrelated'?1:0);assert.equal(r.state.players[0]!.cardStates.D156_RetailDealer?.extraData?.remaining,3);save(`D156-N2-${mode}`,r)}})
})
