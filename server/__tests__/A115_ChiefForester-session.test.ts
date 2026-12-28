import assert from 'node:assert/strict'
import { afterEach, it, describe } from 'vitest'
import { assertRejectedUnchanged, assertRuleOutcome } from './_helpers/negative-rule-audit'
import * as audit14Sow from './_helpers/audit/ae-negative-14-sow'

describe('ae-negative-14-sow', () => {
  const { FORESTER, sessions, save, ok, setup, turn, sow } = audit14Sow
  afterEach(()=>sessions.splice(0).forEach(s=>s.dispose()))
  it('A115 N1 wood accumulation permits exactly one chosen ordinary grain field before collection',()=>{const s=setup(FORESTER);const pending=sow(s,turn(s,0,'forest'));assert.equal(pending.state.players[0]!.resources.wood,0);const submitted=s.commitSelectionChoice(0,{crops:[{row:0,col:1,crop:'grain'},{row:0,col:2,crop:'grain'}]});const actual={ok:submitted.ok,grain:submitted.state.players[0]!.resources.grain,wood:submitted.state.players[0]!.resources.wood,stacks:submitted.state.players[0]!.fields.map(f=>f.stacks)};save('A115-N1-two-fields',{pending,submitted,actual});assertRuleOutcome(actual,{ok:false,grain:2,wood:0,stacks:[[],[]]});ok(s.undoAction());sow(s,turn(s,0,'forest'));const r=ok(s.commitSelectionChoice(0,{crops:[{row:0,col:2,crop:'grain'}]}));assert.equal(r.state.players[0]!.resources.grain,1);assert.equal(r.state.players[0]!.resources.wood,3);assert.deepEqual(r.state.players[0]!.fields.map(f=>f.stacks),[[],[{kind:'grain',remaining:3}]]);save('A115-N1',{pending,r})})
  it('A115 N2 decline keeps seeds and no seed cannot sow a field',()=>{const s=setup(FORESTER);let r=turn(s,0,'forest');assert.ok(r.interaction.stateId==='wait'&&r.interaction.request.kind==='choice');const o=r.interaction.request.options.find(o=>o.value==='__skip__');assert.ok(o);r=ok(s.resolveChoice(0,o.value));assert.equal(r.state.players[0]!.resources.grain,2);assert.equal(r.state.players[0]!.resources.wood,3);const zero=turn(setup(FORESTER,state=>state.players[0]!.resources.grain=0),0,'forest');assert.equal(zero.state.players[0]!.resources.wood,3);assert.deepEqual(zero.state.players[0]!.fields.map(f=>f.stacks),[[],[]]);save('A115-N2',{r,zero})})
  it('A115 N3 nonwood hand and actual opponent collection cannot offer owner restricted sow',()=>{const clay=turn(setup(FORESTER),0,'clay-pit');assert.equal(clay.state.players[0]!.resources.grain,2);const hand=turn(setup(FORESTER,undefined,false),0,'forest');assert.equal(hand.state.players[0]!.resources.grain,2);const s=setup(FORESTER);turn(s,0,'day-laborer');const other=turn(s,1,'forest');assert.equal(other.state.players[0]!.resources.grain,2);assert.deepEqual(other.state.players[0]!.fields.map(f=>f.stacks),[[],[]]);save('A115-N3',{clay,hand,other})})
  it('A115 N4 occupied farm tile invalid target and wrong actor reject then one valid sow',()=>{const s=setup(FORESTER,state=>{state.players[0]!.fields[0]!.stacks=[{kind:'grain',remaining:2}];state.players[0]!.fields.push({row:0,col:3,stacks:[]})});sow(s,turn(s,0,'forest'));for(const crop of[{row:99,col:99,crop:'grain'},{row:0,col:1,crop:'grain'},{row:0,col:2,crop:'vegetable'}] as const)assertRejectedUnchanged(s,()=>s.commitSelectionChoice(0,{crops:[crop]}));assertRejectedUnchanged(s,()=>s.commitSelectionChoice(1,{crops:[{row:0,col:2,crop:'grain'}]}));const r=ok(s.commitSelectionChoice(0,{crops:[{row:0,col:2,crop:'grain'}]}));assert.equal(r.state.players[0]!.resources.grain,1);assert.deepEqual(r.state.players[0]!.fields[0]!.stacks,[{kind:'grain',remaining:2}]);save('A115-N4',r)})
  it('A115 N5 whole sow action undo restores seeds fields and source before one retry',()=>{const s=setup(FORESTER);sow(s,turn(s,0,'forest'));const first=ok(s.commitSelectionChoice(0,{crops:[{row:0,col:1,crop:'grain'}]}));const undone=ok(s.undoAction());assert.equal(undone.state.players[0]!.resources.grain,2);assert.equal(undone.state.players[0]!.resources.wood,0);assert.deepEqual(undone.state.players[0]!.fields.map(f=>f.stacks),[[],[]]);sow(s,turn(s,0,'forest'));const retry=ok(s.commitSelectionChoice(0,{crops:[{row:0,col:2,crop:'grain'}]}));assert.equal(retry.state.players[0]!.resources.grain,1);assert.equal(retry.state.players[0]!.resources.wood,3);save('A115-N5',{first,undone,retry})})
})

describe('A115_ChiefForester asks only for a real sowing choice', () => {
  const { FORESTER, sessions, ok, setup, turn } = audit14Sow
  afterEach(() => sessions.splice(0).forEach(s => s.dispose()))
  const acceptForester = (fields: number) => {
    const s = setup(FORESTER, state => {
      state.players[0]!.fields = Array.from({ length: fields }, (_, n) => ({ row: 0, col: n + 2, stacks: [] }))
      state.players[0]!.resources.grain = 1
    })
    const offer = turn(s, 0, 'forest')
    assert.ok(offer.interaction.stateId === 'wait' && offer.interaction.sourceCard === FORESTER, JSON.stringify(offer.interaction))
    const option = offer.interaction.request.kind === 'choice' && offer.interaction.request.options.find(o => o.value !== '__skip__')
    assert.ok(option)
    return ok(s.resolveChoice(0, option.value))
  }

  it('sows the only empty field with the only crop on accept', () => {
    const r = acceptForester(1)
    assert.notEqual(r.interaction.stateId === 'wait' && r.interaction.request.kind, 'farm-select')
    assert.deepEqual(r.state.players[0]!.fields[0]!.stacks, [{ kind: 'grain', remaining: 3 }])
    assert.equal(r.state.players[0]!.resources.grain, 0)
  })

  it('still asks which field when two fields are empty', () => {
    const r = acceptForester(2)
    assert.ok(r.interaction.stateId === 'wait' && r.interaction.request.kind === 'farm-select')
    assert.equal(r.state.players[0]!.resources.grain, 1)
  })
})
