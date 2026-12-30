import assert from 'node:assert/strict'
import { afterEach, it, describe } from 'vitest'
import { assertRejectedUnchanged } from './_helpers/negative-rule-audit'
import { createWorkSession } from './_helpers/session-fixtures'
import '../../shared/cards/G/G142_ManureShoveler'
import '../../shared/cards/M/M111_NoTillFarming'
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
  it('D003 N5 sows only a real field, never an unused space of No-Till Farming',()=>{
    const play=(fields:typeof FIRST[])=>{
      const s=setup(FURROWS,8,state=>{const p=state.players[0]!;p.fields=fields.map(f=>({...f,stacks:[]}));p.resources.grain=1;p.minorPlayed=['M111_NoTillFarming']})
      menu(s)
      const r=ok(s.resolveChoice(0,FURROWS)),sow=r.interaction.stateId==='wait'?r.interaction.request.options?.find(o=>o.labelKey==='actions.sow.name'):undefined
      return {s,r,sow}
    }
    const noField=play([])
    assert.equal(noField.sow,undefined,JSON.stringify(noField.r.interaction))
    const oneField=play([FIRST])
    assert.ok(oneField.sow,JSON.stringify(oneField.r.interaction))
    const sown=ok(oneField.s.resolveChoice(0,oneField.sow.value))
    assert.ok(!(sown.interaction.stateId==='wait'&&sown.interaction.request.kind==='farm-select'),JSON.stringify(sown.interaction))
    assert.deepEqual(sown.state.players[0]!.fields[0]!.stacks,[{kind:'grain',remaining:3}])
  })
})

const manureShovelerGrainAtSow = (card: string, withShoveler: boolean) => {
  const session = createWorkSession({ options: { playerCount: 3 }, configure: state => {
    state.round = 5
    const p = state.players[0]!
    p.minorHand = [card]
    p.occupationPlayed = withShoveler ? ['G142_ManureShoveler'] : []
    p.resources.sheep = 2
    p.pastures = [{ id: 'sh', animalType: 'sheep', animalCount: 2, size: 2, stables: 0, tiles: [{ row: 1, col: 3 }, { row: 1, col: 4 }] }]
    p.fields = [
      { row: 0, col: 1, stacks: [] }, { row: 0, col: 2, stacks: [] },
      { row: 0, col: 3, stacks: [{ kind: 'grain', remaining: 1 }] }, { row: 0, col: 4, stacks: [{ kind: 'grain', remaining: 1 }] },
    ]
    Object.assign(p.resources, { grain: 1, food: 10 })
  } })
  try {
    let r = session.takeAction(0, 'meeting-place')
    for (let i = 0; i < 8 && r.ok && r.interaction.stateId === 'wait' && r.interaction.request.kind !== 'farm-select'; i++) {
      const options = r.interaction.request.options ?? []
      const next = options.find(o => o.value === card) ?? options.find(o => o.value.startsWith('action-improvement-')) ?? options.find(o => !o.value.startsWith('__'))
      if (!next) break
      r = session.resolveChoice(r.interaction.playerIndex, next.value)
    }
    assert.ok(r.interaction.stateId === 'wait' && r.interaction.request.kind === 'farm-select', JSON.stringify(r.interaction))
    return r.state.players[0]!.resources.grain
  } finally {
    session.dispose()
  }
}

describe('D003_Furrows sow is not a Sow action', () => {
  it('gives Manure Shoveler no grain before the card sow', () => {
    assert.deepEqual([manureShovelerGrainAtSow('D003_Furrows', true), manureShovelerGrainAtSow('D003_Furrows', false)], [1, 1])
  })
})
