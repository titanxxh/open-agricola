import { afterEach, expect, it } from 'vitest'
import { sessionOptions } from './_helpers/card-regression-session'
import { accept, cardSession, disposeCardSessions, ok, endRound } from './_helpers/single-card-session'

afterEach(disposeCardSessions)

it.each(['grain-seeds', 'exchange'])('H114 limit to current receipt from %s', mode => {
  const s = cardSession({ round: 5 }, player => {
    player.pastures = []

    player.occupationPlayed = ['H114_Planter', 'H125_Dockworker', 'H119_FieldForestMaster']
    player.cardStates = { H119_FieldForestMaster: { counters: { wood: 1 } } }
    player.fields = [0, 1, 2].map(col => ({ row: 0, col, stacks: [] }))
    Object.assign(player.resources, { wood: 6, grain: 2 })
  })
  const count = mode === 'exchange' ? 2 : 1
  const start = () => {
    if (mode !== 'exchange') return ok(s.takeAction(0, mode))
    const menu = ok(s.takeAnytimeAction(0, 'exchange'))
    const opt = sessionOptions(menu).find(
      o =>
        o.sourceCard === 'H125_Dockworker' &&
        o.effectPreview?.kind === 'resourceExchange' &&
        o.effectPreview.resourcesPaid?.wood === 6 &&
        o.effectPreview.resourcesGained?.grain === 2,
    )!
    return ok(s.resolveChoice(0, 'bulk:' + opt.value.split(':')[1] + '=2'))
  }
  const r = start()
  expect(r.state.players[0]!.resources.grain).toBe(2 + count)
  accept(s, r)
  const crops = [0, 1, 2].map(col => ({ row: 0, col, crop: 'grain' as const }))
  expect(s.commitSelectionChoice(0, { crops: crops.slice(0, count + 1) }).ok).toBe(false)
  const afterSow = ok(s.commitSelectionChoice(0, { crops: crops.slice(0, count) })).state.players[0]!
  expect(afterSow.resources.grain).toBe(2)
  expect(afterSow.cardStates['H119_FieldForestMaster']?.counters?.wood).toBe(1)
})

it('H114 excludes harvest grain', () => {
  const s = cardSession({ round: 4 }, (player, state) => {
    player.pastures = []
    for (const participant of state.players) participant.resources.food = 12

    player.occupationPlayed = ['H114_Planter']
    player.fields = [{ row: 0, col: 1, stacks: [{ kind: 'grain', remaining: 1 }] }]
  })
  const r = endRound(s, i => {
    expect(i.request.kind).not.toBe('choice')
    return undefined
  })
  expect(r.state.players[0]!.resources.grain).toBe(1)
})

it('H114 recipient controls the immediate sow when a visitor pays the owner', () => {
  const s = cardSession({ round: 5 }, (player, state) => {
    player.pastures = []

    const [p, q] = state.players
    p!.minorPlayed = ['A039_Chapel']
    p!.occupationPlayed = ['H114_Planter']
    p!.fields = [{ row: 0, col: 1, stacks: [] }]
    q!.resources.grain = 1
    state.currentPlayerIndex = 1
  })
  let r = ok(s.takeAction(1, 'A039_Chapel'))
  if (r.interaction.stateId === 'wait' && r.interaction.request.kind === 'confirm-player-switch')
    r = ok(s.resolveChoice(1, 'confirm'))
  expect(r.interaction).toMatchObject({ stateId: 'wait', playerIndex: 0 })
  r = accept(s, r)
  expect(r.state.players[0]!.fields[0]!.stacks).toMatchObject([{ kind: 'grain', remaining: 3 }])
  expect(r.state.players.map(p => p.resources.grain)).toEqual([0, 0])
})

it.each([true, false])('H114 sow is not a Sow action for G142_ManureShoveler, G142 played=%s', (g142) => {
  const s = cardSession({ players: 3, round: 5 }, player => {
    player.occupationPlayed = ['H114_Planter', ...(g142 ? ['G142_ManureShoveler'] : [])]
    player.pastures = [{ id: 'sheep', animalType: 'sheep', animalCount: 2, size: 2, stables: 0, tiles: [{ row: 0, col: 3 }, { row: 0, col: 4 }] }]
    player.fields = [{ row: 0, col: 1, stacks: [] }]
    Object.assign(player.resources, { sheep: 2, grain: 0 })
  })
  const r = ok(s.takeAction(0, 'grain-seeds'))
  expect(r.state.players[0]!.resources.grain).toBe(1)
  const sown = ok(accept(s, r))
  expect(sown.state.players[0]!.resources.grain).toBe(0)
  expect(sown.state.players[0]!.fields[0]!.stacks).toEqual([{ kind: 'grain', remaining: 3 }])
})
