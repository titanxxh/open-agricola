import assert from 'node:assert/strict'
import { afterEach, it, describe } from 'vitest'
import { assertRejectedUnchanged } from './_helpers/negative-rule-audit'
import * as audit23Crop from './_helpers/audit/ae-negative-23-crop'

describe('ae-negative-23-crop', () => {
  const { FURROWS, sessions, save, ok, finish, menu, FIRST, SECOND, THIRD, make, cropMenu, setup } = audit23Crop
  afterEach(()=>sessions.splice(0).forEach(s=>s.dispose()))
  it('D003 N1 actual passing purchase sows exactly one paid grain field and rejects two fields before legal continuation',()=>{const s=make(FURROWS),a=cropMenu(s,FURROWS,'sow'),rejected=assertRejectedUnchanged(s,()=>s.commitSelectionChoice(0,{crops:[{...FIRST,crop:'grain'},{...SECOND,crop:'grain'}]})),wrongActor=assertRejectedUnchanged(s,()=>s.commitSelectionChoice(1,{crops:[{...FIRST,crop:'grain'}]})),r=finish(s,ok(s.commitSelectionChoice(0,{crops:[{...SECOND,crop:'grain'}]})),false);assert.equal(r.state.players[0]!.resources.grain,1);assert.deepEqual(r.state.players[0]!.fields.map(f=>f.stacks),[[],[{kind:'grain',remaining:3}],[]]);assert.ok(r.state.players[1]!.minorHand.includes(FURROWS));save('D003-N1',{a,rejected,wrongActor,r})})
  it('D003 N2 malformed or occupied crop target rejects before a real one vegetable field sow when grain is also sowable',()=>{const s=make(FURROWS,1,1,true),a=cropMenu(s,FURROWS,'sow');for(const tile of[{row:99,col:99},FIRST,THIRD])assertRejectedUnchanged(s,()=>s.commitSelectionChoice(0,{crops:[{...tile,crop:'vegetable'}]}));const r=finish(s,ok(s.commitSelectionChoice(0,{crops:[{...SECOND,crop:'vegetable'}]})),false);assert.equal(r.state.players[0]!.resources.vegetable,0);assert.equal(r.state.players[0]!.resources.grain,1);assert.deepEqual(r.state.players[0]!.fields[1]!.stacks,[{kind:'vegetable',remaining:2}]);assert.deepEqual(r.state.players[0]!.fields[0]!.stacks,[{kind:'grain',remaining:3}]);save('D003-N2',{a,r})})
  it('D003 N3 decline or absent crop supply causes no sow and whole action undo restores paid seed field and passing hands',()=>{for(const grain of[0,2]){const s=make(FURROWS,grain),pending=menu(s),chosen=ok(s.resolveChoice(0,FURROWS)),r=finish(s,chosen,false);assert.equal(r.state.players[0]!.resources.grain,grain);assert.ok(r.state.players[0]!.fields.every(f=>f.stacks.length===0));save(`D003-N3-decline-${grain}`,{pending,chosen,r})}const s=make(FURROWS),a=cropMenu(s,FURROWS,'sow'),r=finish(s,ok(s.commitSelectionChoice(0,{crops:[{...FIRST,crop:'grain'}]})),false),undone=ok(s.undoAction());assert.equal(undone.state.players[0]!.resources.grain,2);assert.ok(undone.state.players[0]!.fields.every(f=>f.stacks.length===0));assert.ok(undone.state.players[0]!.minorHand.includes(FURROWS));const b=cropMenu(s,FURROWS,'sow'),retry=finish(s,ok(s.commitSelectionChoice(0,{crops:[{...SECOND,crop:'grain'}]})),false);assert.equal(retry.state.players[0]!.resources.grain,1);save('D003-N3',{a,r,undone,b,retry})})
  it('D003 N4 one empty field and one crop sow on accept without a farm prompt',()=>{
    const s=setup(FURROWS,8,state=>{const p=state.players[0]!;p.fields=[{...FIRST,stacks:[]}];p.resources.grain=1})
    menu(s)
    let r=ok(s.resolveChoice(0,FURROWS))
    assert.ok(r.interaction.stateId==='wait'&&r.interaction.request.kind==='choice',JSON.stringify(r.interaction))
    const sow=r.interaction.request.options.find(o=>o.value!=='__skip__'&&o.value!=='__done__')
    assert.ok(sow)
    r=ok(s.resolveChoice(0,sow.value))
    assert.ok(!(r.interaction.stateId==='wait'&&r.interaction.request.kind==='farm-select'),JSON.stringify(r.interaction))
    assert.equal(r.state.players[0]!.resources.grain,0)
    assert.deepEqual(r.state.players[0]!.fields[0]!.stacks,[{kind:'grain',remaining:3}])
  })
})
