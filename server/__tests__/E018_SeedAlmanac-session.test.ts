import assert from 'node:assert/strict'
import { afterEach, it, describe } from 'vitest'
import { assertRejectedUnchanged } from './_helpers/negative-rule-audit'
import * as audit31Plows from './_helpers/audit/ae-negative-31-plows'
import { createWorkSession } from './_helpers/session-fixtures'

const fillFarm = (player: { roomTiles: { row: number; col: number }[]; fields: unknown[] }, free = 0) => {
  const tiles = [0, 1, 2].flatMap(row => [0, 1, 2, 3, 4].map(col => ({ row, col })))
    .filter(tile => !player.roomTiles.some(room => room.row === tile.row && room.col === tile.col))
  player.fields = tiles.slice(free).map(tile => ({ ...tile, stacks: [] }))
}

describe('ae-negative-31-plows', () => {
  const { sessions, ok, options, actor, save, setup, choose, finish, improvement, offer, take, prerequisites, hand, buy, noSource, accept, advanceOwner, minorSetup } = audit31Plows
  afterEach(() => sessions.splice(0).forEach(s => s.dispose()))
  it.each([[0, false], [1, true]])('E018 S1 with %i free farmyard spaces the plow offer is %s', (free, offered) => {
    const card = 'E018_SeedAlmanac', s = setup(card, 14, st => {
      prerequisites(st, 4)
      st.players[0]!.minorHand = ['E050_WildGreens']
      Object.assign(st.players[0]!.resources, { food: 5, clay: 2 })
      fillFarm(st.players[0]!, free)
    })
    let r = take(s, 'major-improvement')
    if (!options(r).some(o => o.value === 'E050_WildGreens'))
      r = choose(s, r, o => o.value.startsWith('action-improvement-') || o.labelKey === 'actions.improvement.name')
    r = choose(s, r, o => o.value === 'E050_WildGreens')
    if (offered) r = offer(s, r, card)
    else noSource(r, card)
    assert.equal(JSON.stringify(r.interaction).includes(`"sourceCard":"${card}"`), offered)
    assert.equal(r.state.players[0]!.resources.food, 5)
  })
  it.each([
    ['C037_DwellingMound', 1, false], ['C037_DwellingMound', 2, true],
    ['winter', 1, false], ['winter', 2, true],
  ] as const)('E018 S2 with %s and %i food the plow offer is %s', (extra, food, offered) => {
    const card = 'E018_SeedAlmanac'
    const s = createWorkSession({ seed: 4242, options: { playerCount: 2, enableThroughTheSeasons: extra === 'winter' }, configure(st) {
      st.round = 14
      if (extra === 'winter') st.throughTheSeasons = { startSeason: 'winter', currentSeason: 'winter' } as never
      for (const p of st.players) {
        p.minorHand = ['__test_placeholder__']
        p.occupationHand = ['__test_placeholder__']
        Object.assign(p.resources, { food: 20, wood: 0, clay: 0, reed: 0, stone: 0, grain: 0, vegetable: 0 })
      }
      const owner = st.players[0]!
      owner.minorPlayed = [card, ...(extra === 'winter' ? [] : [extra])]
      prerequisites(st, 4)
      owner.minorHand = ['E050_WildGreens']
      Object.assign(owner.resources, { food, clay: 2 })
    } })
    sessions.push(s)
    let r = take(s, 'major-improvement')
    if (!options(r).some(o => o.value === 'E050_WildGreens'))
      r = choose(s, r, o => o.value.startsWith('action-improvement-') || o.labelKey === 'actions.improvement.name')
    r = choose(s, r, o => o.value === 'E050_WildGreens')
    if (offered) r = offer(s, r, card)
    else noSource(r, card)
    assert.equal(JSON.stringify(r.interaction).includes(`"sourceCard":"${card}"`), offered)
    assert.equal(r.state.players[0]!.resources.food, food)
    if (!offered) return
    r = choose(s, r, o => !['__skip__', '__pass__'].includes(o.value))
    assert.ok(r.interaction.stateId === 'wait' && r.interaction.request.kind === 'farm-select', JSON.stringify(r.interaction))
  })
  it('E018 N1 real purchase pays printed cost and enforces missing resource or occupation', () => {
    const card = 'E018_SeedAlmanac', s = minorSetup(card, 0, 4, 20)
    s.state.players[0]!.resources.reed = 1
    s.loadState(s.state)
    const r = buy(s, card)
    assert.equal(r.state.players[0]!.resources.wood, 0)
    assert.equal(r.state.players[0]!.resources.reed, 0)
    assert.equal(r.state.players[0]!.resources.food, 20)
    save('E018-N1-legal', r)
    {
      const t = minorSetup(card, 0, 4, 20, 14)
      t.state.players[0]!.resources.reed = 0
      t.loadState(t.state)
      let q = take(t, 'meeting-place')
      const branch = options(q).find(o => o.value.startsWith('action-improvement-'))
      if (branch)
        q = ok(t.resolveChoice(actor(q), branch.value))
      assert.ok(!options(q).some(o => o.value === card && !o.disabled), JSON.stringify(q.interaction))
      if (q.interaction.stateId === 'wait' && q.interaction.request.kind === 'choice')
        assertRejectedUnchanged(t, () => t.resolveChoice(actor(q), card))
      assert.ok(q.state.players[0]!.minorHand.includes(card))
      save('E018-N1-resource', q)
    }
    {
      const t = minorSetup(card, 0, 3, 20, 14)
      t.state.players[0]!.resources.reed = 1
      t.loadState(t.state)
      let q = take(t, 'meeting-place')
      const branch = options(q).find(o => o.value.startsWith('action-improvement-'))
      if (branch)
        q = ok(t.resolveChoice(actor(q), branch.value))
      assert.ok(!options(q).some(o => o.value === card && !o.disabled), JSON.stringify(q.interaction))
      if (q.interaction.stateId === 'wait' && q.interaction.request.kind === 'choice')
        assertRejectedUnchanged(t, () => t.resolveChoice(actor(q), card))
      assert.ok(q.state.players[0]!.minorHand.includes(card))
      save('E018-N1-prerequisite', q)
    }
  })
  it('E018 N2 subsequent minor pays one food to plow while self purchase has no retroactive plow', () => { const card = 'E018_SeedAlmanac', s = setup(card, 14, st => { hand(st, card); prerequisites(st, 4); st.players[0]!.minorHand.push('E050_WildGreens'); Object.assign(st.players[0]!.resources, { reed: 1, food: 1 }); }); let r = buy(s, card); noSource(r, card); assert.equal(r.state.players[0]!.fields.length, 0); advanceOwner(s, r); r = improvement(s, take(s, 'major-improvement'), 'E050_WildGreens'); r = finish(s, accept(s, r, card), true); assert.equal(r.state.players[0]!.resources.food, 0); assert.equal(r.state.players[0]!.fields.length, 1); save('E018-N2', r); })
  it('E018 N3 decline unavailable food major purchase and hand-only later minor cannot plow', () => {
    for (const mode of ['decline', 'food', 'major', 'hand', 'opponent']) {
      const card = 'E018_SeedAlmanac', s = setup(card, 14, st => {
        prerequisites(st, 4)
        st.players[0]!.minorHand = ['E050_WildGreens']
        Object.assign(st.players[0]!.resources, { food: mode === 'food' ? 0 : 1, clay: 2 })
        if (mode === 'hand')
          st.players[0]!.minorPlayed = []
        if (mode === 'opponent') {
          st.currentPlayerIndex = 1
          st.players[1]!.minorHand = ['E050_WildGreens']
          st.players[0]!.minorHand = ['__test_placeholder__']
        }
      })
      let r = take(s, 'major-improvement')
      const actorIndex = mode === 'opponent' ? 1 : 0
      const target = mode === 'major' ? 'Major_Fireplace1' : 'E050_WildGreens'
      if (r.state.players[actorIndex]!.minorHand.includes(target) || mode === 'major') {
        if (!options(r).some(o => o.value === target))
          r = choose(s, r, o => o.value.startsWith('action-improvement-') || o.labelKey === 'actions.improvement.name')
        r = choose(s, r, o => o.value === target)
      }
      if (mode === 'decline')
        r = choose(s, offer(s, r, card), o => o.value === '__skip__')
      else {
        noSource(r, card)
        if (mode === 'food')
          assertRejectedUnchanged(s, () => s.resolveChoice(actor(r), 'flow-9'))
      }
      r = finish(s, r, true)
      assert.equal(r.state.players[0]!.fields.length, 0)
      assert.equal(r.state.players[0]!.resources.food, mode === 'food' ? 0 : 1)
      save(`E018-N3-${mode}`, r)
    }
  })
})
