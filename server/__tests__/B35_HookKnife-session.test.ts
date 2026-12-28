import { describe, expect, it, afterEach } from 'vitest'
import { GameSession } from '../game/authoritative-session'
import { stabilizeRandomHands } from './_helpers/stabilize-random-hands'
import { isCardFlagged } from '../../shared/cards/helpers/card-state'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { autoAdvanceRoundEnd } from './_helpers/round-end'
import { revealRoundSpaces } from './_helpers/session-fixtures'

import '../../shared/cards/B/B035_HookKnife'
import type { AnytimeAction } from '../../shared/contract/types';
import assert from 'node:assert/strict'
import * as audit19Animals from './_helpers/audit/ae-negative-19-animals'

const CARD_ID = 'B035_HookKnife'

describe('B035_HookKnife session', () => {
  const sessions: GameSession[] = []
  afterEach(() => sessions.splice(0).forEach(s => s.dispose()))
  const setup = (sheep = 0, playerCount = 2, gain = 0) => {
    const session = new GameSession(undefined, undefined, { playerCount })
    sessions.push(session)
    stabilizeRandomHands(session.state.players)
    const state = session.getState().state
    state.players = state.players.slice(0, playerCount)
    state.currentPlayerIndex = 0
    state.round = 5
    revealRoundSpaces(state, 'sheep-market')

    const player = state.players[0]!
    player.minorPlayed.push(CARD_ID)
    player.stableTiles = [{ row: 0, col: 1 }]
    player.resources.sheep = sheep
    player.fenceSegments = ['H-0-1', 'H-0-2', 'H-0-3', 'H-1-1', 'H-1-2', 'H-1-3', 'V-0-1', 'V-0-4'].map(edge => ({ edge, type: 'fence' as const, source: { kind: 'own' as const, ownerPlayerId: player.id } }))
    player.pastures = [{ id: 'hook-knife-pasture', size: 3, tiles: [{ row: 0, col: 1 }, { row: 0, col: 2 }, { row: 0, col: 3 }], stables: 1, animalType: sheep ? 'sheep' : null, animalCount: sheep }]
    state.actionSpaces.find(space => space.id === 'sheep-market')!.resources.sheep = gain
    session.loadState(state)
    return session
  }

  const takeSheep = (session: GameSession, total: number) => {
    const pending = session.takeAction(0, 'sheep-market')
    expect(pending.ok, pending.ok ? '' : pending.error).toBe(true)
    if (pending.interaction.stateId !== 'wait' || pending.interaction.request.kind !== 'animal-reorg') return pending
    return session.resolveChoice(0, 'confirm', { zones: [{ id: 'hook-knife-pasture', zoneType: 'pasture', animalType: 'sheep', animalCount: total }] })
  }

  it('2-player: 7 housed sheep do not reach the threshold of 8', () => {
    const resp = takeSheep(setup(6, 2, 1), 7)
    expect(resp.state.players[0]!.cardStates?.B035_HookKnife?.counters?.bonusVp ?? 0).toBe(0)
    expect(resp.interaction.anytimeActions.map((a: AnytimeAction) => a.id)).not.toContain('B35-hook-knife-anytime')
  })

  it('2-player: housing the eighth sheep grants 2 VP at once', () => {
    const resp = takeSheep(setup(7, 2, 1), 8)
    expect(resp.ok).toBe(true)
    expect(resp.state.players[0]!.cardStates?.B035_HookKnife?.counters?.bonusVp).toBe(2)
    expect(resp.interaction.anytimeActions.map((a: AnytimeAction) => a.id)).not.toContain('B35-hook-knife-anytime')
  })

  it('3-player: threshold is 7, housing the seventh sheep grants 2 VP', () => {
    const resp = takeSheep(setup(6, 3, 1), 7)
    expect(resp.ok).toBe(true)
    expect(resp.state.players[0]!.cardStates?.B035_HookKnife?.counters?.bonusVp).toBe(2)
  })

  it('one-time only', () => {
    const session = setup(7, 2, 2)
    const resp = takeSheep(session, 9)
    expect(isCardFlagged(resp.state.players[0]!, CARD_ID)).toBe(true)
    expect(resp.state.players[0]!.cardStates?.B035_HookKnife?.counters?.bonusVp).toBe(2)
  })

  it('the threshold sheep born in the final breeding still pays before scoring', () => {
    const session = setup(7, 2)
    const state = session.getState().state
    state.round = 14
    state.players.forEach(player => { markAllWorkersUsed(state, player); player.resources.food = 20 })
    session.loadState(state)
    const resp = autoAdvanceRoundEnd(session)
    expect(resp.ok, resp.ok ? '' : resp.error).toBe(true)
    expect(resp.state.players[0]!.resources.sheep).toBe(8)
    expect(resp.state.players[0]!.cardStates?.B035_HookKnife?.counters?.bonusVp).toBe(2)
  })

  it.each([[7, 0], [8, 2]])('%i housed sheep start the next round without a prompt and hold %i VP', (sheep, vp) => {
    const session = setup(sheep, 2)
    const state = session.getState().state
    state.players.forEach(player => { markAllWorkersUsed(state, player); player.resources.grain = 1 })
    session.loadState(state)
    const resp = session.performRoundEnd()
    expect(resp.ok, resp.ok ? '' : resp.error).toBe(true)
    expect(resp.state.round).toBe(6)
    expect(resp.interaction.stateId).toBe('idle')
    expect(resp.state.players[0]!.cardStates?.B035_HookKnife?.counters?.bonusVp ?? 0).toBe(vp)
  })
})

describe('ae-negative-19-animals', () => {
  const { KNIFE, sessions, save, ok, setup, turn, buy, bonus, housing, resolveAnimals, knifeWindow, claimKnife } = audit19Animals
  afterEach(()=>sessions.splice(0).forEach(s=>s.dispose()))
  it('B035 N1 actual one wood purchase at housed sheep threshold pays two points once and lower threshold does not',()=>{for(const sheep of[7,8,9]){const s=setup(KNIFE,state=>{housing(state,sheep,3);state.players[0]!.stableTiles=[{row:0,col:1}];state.players[0]!.resources.wood=1},false),{pending,r}=buy(s,KNIFE);assert.equal(r.state.players[0]!.resources.wood,0);assert.equal(bonus(r,KNIFE),sheep>=8?2:0);if(sheep>=8){const claimed=claimKnife(s);assert.equal(bonus(claimed.r,KNIFE),2);save(`B035-N1-${sheep}`,{pending,r,claimed})}else{const host=knifeWindow(s);assert.ok(!host.interaction.anytimeActions.some(a=>a.id==='B35-hook-knife-anytime'));assert.equal(bonus(host,KNIFE),0);save(`B035-N1-${sheep}`,{pending,r,host})}}})
  it('B035 N2 actual sheep gain crosses two three and four player thresholds and pays only once',()=>{for(const players of[2,3,4]){const threshold=[0,9,8,7,6][players]!,s=setup(KNIFE,state=>{housing(state,threshold-1,3);state.players[0]!.stableTiles=[{row:0,col:1}];state.actionSpaces.find(a=>a.id==='sheep-market')!.resources.sheep=1},true,players);assert.equal(bonus(s.getState(),KNIFE),0);const pending=turn(s,0,'sheep-market'),acquired=resolveAnimals(s,pending,threshold);assert.equal(acquired.state.players[0]!.resources.sheep,threshold);const claimed=claimKnife(s);assert.equal(bonus(claimed.r,KNIFE),2);assert.equal(bonus(s.getState(),KNIFE),2);save(`B035-N2-${players}`,{pending,acquired,claimed})}})
  it('B035 N3 hand and overflow discarded sheep cannot enable bonus and undo acquisition restores sheep before retry and one payment',()=>{const overflow=setup(KNIFE,state=>{housing(state,6,3);state.players[0]!.houseAnimals = { '2-0': 'sheep' };state.players[0]!.resources.sheep=7;state.actionSpaces.find(a=>a.id==='sheep-market')!.resources.sheep=2});let op=turn(overflow,0,'sheep-market');if(op.interaction.stateId==='wait'&&op.interaction.request.kind==='animal-reorg'){const zones=op.interaction.request.zones.map(z=>z.id.startsWith('pasture:')?{...z,animalType:'sheep',animalCount:6,animalCounts:undefined}:z.id==='house:2-0'?{...z,animalType:'sheep',animalCount:1,animalCounts:undefined}:z);op=ok(overflow.resolveChoice(0,'confirm',{zones}))}const o=resolveAnimals(overflow,op),oh=knifeWindow(overflow);assert.equal(o.state.players[0]!.resources.sheep,7);assert.equal(bonus(oh,KNIFE),0);assert.ok(!oh.interaction.anytimeActions.some(a=>a.id==='B35-hook-knife-anytime'));const hand=setup(KNIFE,state=>{housing(state,8,3);state.players[0]!.stableTiles=[{row:0,col:1}]},false),h=knifeWindow(hand);assert.equal(bonus(h,KNIFE),0);assert.ok(!h.interaction.anytimeActions.some(a=>a.id==='B35-hook-knife-anytime'));const s=setup(KNIFE,state=>{housing(state,7,3);state.players[0]!.stableTiles=[{row:0,col:1}];state.actionSpaces.find(a=>a.id==='sheep-market')!.resources.sheep=1}),r=resolveAnimals(s,turn(s,0,'sheep-market'),8),undone=ok(s.undoAction());assert.equal(bonus(undone,KNIFE),0);assert.equal(undone.state.players[0]!.resources.sheep,7);const retry=resolveAnimals(s,turn(s,0,'sheep-market'),8),claimed=claimKnife(s);assert.equal(bonus(claimed.r,KNIFE),2);save('B035-N3',{o,oh,h,r,undone,retry,claimed})})
})
