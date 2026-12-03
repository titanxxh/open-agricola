import assert from 'node:assert/strict'
import { afterEach, it, describe } from 'vitest'
import { familySize, workersAvailable } from '../../shared/domain/player'
import { assertRejectedUnchanged } from './_helpers/negative-rule-audit'
import * as audit55Placement from './_helpers/audit/ae-negative-55-placement'
import { expectCardRecalls } from './_helpers/worker-recall'

describe('ae-negative-55-placement', () => {
  const { sessions, ok, save, make, finish, ready, cycle } = audit55Placement
  afterEach(() => sessions.splice(0).forEach(session => session.dispose()))
  it('D150 N1 real first Forest then second urgent growth recalls the first parent and allows another placement while newborn stays used', () => {
    const cardId = 'D150_GodlySpouse'
    const s = make(cardId, undefined, true, 14)
    const first = finish(s, ok(s.takeAction(0, 'forest')))
    cycle(s)
    const grown = finish(s, ok(s.takeAction(0, 'urgent-wish-children')), true)
    assert.equal(familySize(grown.state.players[0]!), 3)
    assert.equal(grown.state.actionSpaces.find(a => a.id === 'forest')!.takenBy.length, 0)
    assert.equal(workersAvailable(grown.state, grown.state.players[0]!), 1)
    assert.equal(grown.state.actionSpaces.find(a => a.id === 'urgent-wish-children')!.takenBy.length, 2)
    expectCardRecalls(grown, [{ cardId, playerId: 'p1', workerId: '1', fromSpaceId: 'forest' }])
    for (const [actor, space] of [[1, 'fishing'], [2, 'resource-market-4'], [3, 'grove']] as const) {
      assert.equal(ready(s).state.currentPlayerIndex, actor)
      finish(s, ok(s.takeAction(actor, space)))
    }
    assert.equal(ready(s).state.currentPlayerIndex, 0)
    const third = finish(s, ok(s.takeAction(0, 'day-laborer')))
    assert.equal(third.state.actionSpaces.find(a => a.id === 'forest')!.takenBy.length, 0)
    assert.equal(third.state.actionSpaces.find(a => a.id === 'day-laborer')!.takenBy.length, 1)
    save('D150-N1', { first, grown, third })
  })
  it('D150 N2 first Meeting Place stays occupied after second real urgent growth and hand-only card cannot recall first Forest',()=>{for(const mode of['meeting','hand']){const s=make('D150_GodlySpouse',undefined,mode!=='hand',14),space=mode==='meeting'?'meeting-place':'forest',first=finish(s,ok(s.takeAction(0,space)));cycle(s);const r=finish(s,ok(s.takeAction(0,'urgent-wish-children')),true);assert.equal(familySize(r.state.players[0]!),3);assert.equal(r.state.actionSpaces.find(a=>a.id===space)!.takenBy.length,1);assert.equal(workersAvailable(r.state,r.state.players[0]!),0);save(`D150-N2-${mode}`,{first,r})}})
  it('D150 N3 first-person urgent growth does not recall that parent and no-room normal growth rejects before legal unrelated placement',()=>{const s=make('D150_GodlySpouse',undefined,true,14),r=finish(s,ok(s.takeAction(0,'urgent-wish-children')),true);assert.equal(familySize(r.state.players[0]!),3);assert.equal(r.state.actionSpaces.find(a=>a.id==='urgent-wish-children')!.takenBy.length,2);assert.equal(workersAvailable(r.state,r.state.players[0]!),1);const c=make('D150_GodlySpouse',undefined,true,14),rejected=assertRejectedUnchanged(c,()=>c.takeAction(0,'wish-children')),control=finish(c,ok(c.takeAction(0,'grain-seeds')));assert.equal(familySize(control.state.players[0]!),2);save('D150-N3',{r,rejected,control})})
})
