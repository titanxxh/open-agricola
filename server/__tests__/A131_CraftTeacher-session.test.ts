import { describe, expect, it, afterEach } from 'vitest'
import { resolveNonSkipChoice, resolveTriggerIfPresent } from './_helpers/trigger-select'
import { sessionOptions, setupOccupationSession } from './_helpers/batch07-card-play'

import '../../shared/cards/A/A116_WoodCutter'
import '../../shared/cards/A/A125_Priest'
import '../../shared/cards/A/A131_CraftTeacher'
import '../../shared/cards/A/A134_FullFarmer'
import assert from 'node:assert/strict'
import { assertRejectedUnchanged } from './_helpers/negative-rule-audit'
import * as audit15Craft from './_helpers/audit/ae-negative-15-craft'

describe('A131 Craft Teacher through Session', () => {
  it('settles each free occupation in order and rejects a repeat play after Joinery', ({ onTestFinished }) => {
    const session = setupOccupationSession({
      cardId: 'A131_CraftTeacher',
      playerCount: 3,
      played: ['A131_CraftTeacher'],
      hand: ['A134_FullFarmer', 'A116_WoodCutter', 'A125_Priest'],
    })
    onTestFinished(() => session.dispose())
    Object.assign(session.state.players[0]!.resources, { wood: 2, stone: 2 })
    session.state.availableMajorImprovements = ['Major_Joinery']
    session.loadState(session.state)

    const built = session.takeAction(0, 'major-improvement')
    expect(built.state.players[0]!.improvements).toContain('Major_Joinery')
    const offer = resolveTriggerIfPresent(session, built, 'A131_CraftTeacher')
    const branches = sessionOptions(offer).filter(option => option.value !== '__skip__')
    expect(branches).toHaveLength(2)
    let response = session.resolveChoice(0, branches[1]!.value)
    expect(sessionOptions(response).map(option => option.value)).toContain('A134_FullFarmer')
    response = session.resolveChoice(0, 'A134_FullFarmer')
    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.resources).toMatchObject({ wood: 1, clay: 1 })
    response = resolveNonSkipChoice(session, response)
    expect(sessionOptions(response).map(option => option.value).sort()).toEqual(['A116_WoodCutter', 'A125_Priest'])
    assertRejectedUnchanged(session, () => session.resolveChoice(0, 'A134_FullFarmer'))

    response = session.resolveChoice(0, 'A116_WoodCutter')
    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.occupationPlayed).toEqual([
      'A131_CraftTeacher', 'A134_FullFarmer', 'A116_WoodCutter',
    ])
    expect(response.state.players[0]!.resources).toMatchObject({ food: 0, wood: 1, clay: 1 })
    expect(response.state.events.filter(event => event.type === 'card.played').map(event => event.cardId))
      .toEqual(['Major_Joinery', 'A134_FullFarmer', 'A116_WoodCutter'])
  })
})

describe('ae-negative-15-craft', () => {
  const { CRAFT, sessions, save, ok, setup, buyMajor, teach } = audit15Craft
  afterEach(()=>sessions.splice(0).forEach(s=>s.dispose()))
  it('A131 N1 each named workshop permits exactly two free occupations with zero food',()=>{for(const major of ['Major_Joinery','Major_Pottery','Major_Basket']){const s=setup(CRAFT,state=>state.players[0]!.resources.food=0);const pending=buyMajor(s,major);const r=teach(s,pending,['A110_Roughcaster','A114_SeasonalWorker']);assert.deepEqual([...r.state.players[0]!.occupationPlayed].sort(),[CRAFT,'A110_Roughcaster','A114_SeasonalWorker'].sort());assert.equal(r.state.players[0]!.resources.food,0);assert.ok(r.state.players[0]!.occupationHand.includes('A119_FirewoodCollector'));assertRejectedUnchanged(s,()=>s.resolveChoice(0,'A119_FirewoodCollector'));save(`A131-N1-${major}`,{pending,r})}})
  it('A131 N2 declining all or after one free occupation preserves unused hand and food',()=>{for(const cards of [[],['A110_Roughcaster']]){const s=setup(CRAFT,state=>state.players[0]!.resources.food=0);const r=teach(s,buyMajor(s,'Major_Joinery'),cards);assert.equal(r.state.players[0]!.occupationPlayed.length,1+cards.length);assert.equal(r.state.players[0]!.resources.food,0);save(`A131-N2-${cards.length}`,r)}})
  it('A131 N3 unrelated major and unplayed Teacher cannot grant occupations',()=>{const s=setup(CRAFT);const unrelated=buyMajor(s,'Major_Fireplace1');assert.equal(unrelated.state.players[0]!.occupationPlayed.length,1);const hs=setup(CRAFT,undefined,false);const hand=buyMajor(hs,'Major_Joinery');assert.equal(hand.state.players[0]!.occupationPlayed.length,0);save('A131-N3',{unrelated,hand})})
  it('A131 N4 invalid occupation wrong actor and whole action undo restore workshop and free plays',()=>{const s=setup(CRAFT,state=>state.players[0]!.resources.food=0);const pending=buyMajor(s,'Major_Joinery');assertRejectedUnchanged(s,()=>s.resolveChoice(1,'A110_Roughcaster'));assertRejectedUnchanged(s,()=>s.resolveChoice(0,'A999_Nonexistent'));const first=teach(s,pending,['A110_Roughcaster','A114_SeasonalWorker']);const undone=ok(s.undoAction());assert.deepEqual(undone.state.players[0]!.occupationPlayed,[CRAFT]);assert.ok(!undone.state.players[0]!.improvements.includes('Major_Joinery'));const retry=teach(s,buyMajor(s,'Major_Joinery'),['A110_Roughcaster']);assert.equal(retry.state.players[0]!.occupationPlayed.length,2);save('A131-N4',{first,undone,retry})})
})
