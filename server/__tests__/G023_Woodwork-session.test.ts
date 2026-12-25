import { afterEach, expect, it } from 'vitest'
import { revealRoundSpaces } from './_helpers/session-fixtures'
import { sessionOptions } from './_helpers/card-regression-session'
import { cardSession, disposeCardSessions, ok } from './_helpers/single-card-session'

afterEach(disposeCardSessions)

it.each([
  ['fencing', 'fence'],
  ['fencing', 'stables'],
  ['farm-expansion', 'fence'],
  ['farm-expansion', 'stables'],
])('G023 %s starting with %s', (space, first) => {
  const s = cardSession({ round: 10 }, (player, state) => {
    player.pastures = []

    player.minorPlayed = ['G023_Woodwork']
    player.resources.wood = 6
    revealRoundSpaces(state, 'fencing')
  })
  let r = ok(s.takeAction(0, space!))
  for (let i = 0; i < 4 && r.interaction.stateId === 'wait' && r.interaction.request.kind === 'choice'; i++) {
    const opts = sessionOptions(r)
    const pick =
      opts.find(o => o.labelKey === 'actions.' + first + '.name') ??
      opts.find(o => o.sourceCard === 'G023_Woodwork') ??
      opts.find(o => !o.disabled)
    if (!pick) throw Error(JSON.stringify(opts))
    r = ok(s.resolveChoice(0, pick.value))
  }
  const submit = (kind: string) =>
    ok(
      s.commitSelectionChoice(
        0,
        kind === 'fence' ? { edges: ['H-0-1', 'H-1-1', 'V-0-1', 'V-0-2'] } : { stables: [{ row: 0, col: 2 }] },
      ),
    )
  expect(r.interaction).toMatchObject({
    stateId: 'wait',
    request: { kind: 'farm-select', farm: { farmType: first === 'fence' ? 'fence' : 'stable' } },
  })
  submit(first!)
  r = submit(first === 'fence' ? 'stables' : 'fence')
  expect(r.state.players[0]!.fenceSegments).toHaveLength(4)
  expect(r.state.players[0]!.stableTiles).toHaveLength(1)
  expect(r.state.players[0]!.resources.wood).toBe(0)
})

it('G023 cannot offer a second stable when out of supply', () => {
  const s = cardSession({ round: 10 }, (player, state) => {
    player.pastures = []

    player.minorPlayed = ['G023_Woodwork']
    player.stableTiles = [1, 2, 3, 4].map(col => ({ row: 0, col }))
    player.resources.wood = 6
    revealRoundSpaces(state, 'fencing')
  })
  const r = ok(s.takeAction(0, 'fencing'))
  expect(r.interaction).toMatchObject({
    stateId: 'wait',
    request: { kind: 'farm-select', farm: { farmType: 'fence' } },
  })
})

it('G023 preserves a separately affordable construction branch', () => {
  const s = cardSession({ round: 5 }, player => {
    player.pastures = []

    player.minorPlayed = ['G023_Woodwork']
    Object.assign(player.resources, { wood: 6, reed: 2 })
  })
  const start = ok(s.takeAction(0, 'farm-expansion'))
  const build = sessionOptions(start).find(o => o.labelKey === 'actions.construct.name')
  expect(build, JSON.stringify(sessionOptions(start))).toBeDefined()
  ok(s.resolveChoice(0, build!.value))
  const r = ok(s.commitSelectionChoice(0, { rooms: [{ row: 0, col: 0 }] }))
  expect(r.state.players[0]!.rooms).toBe(3)
  expect(r.state.players[0]!.resources.wood).toBe(1)
})

it('G023 nested public fence preserves transfer and sheep', () => {
  const s = cardSession({ round: 10 }, (player, state) => {
    player.pastures = []
    for (const participant of state.players) participant.resources.food = 12

    player.minorPlayed = ['G023_Woodwork']
    player.resources.wood = 6
    state.players[1]!.occupationPlayed = ['D170_FoldBuilder']
  })
  let r = ok(s.takeAction(0, 'D170_FoldBuilder'))
  for (let i = 0; i < 4 && r.interaction.stateId === 'wait' && r.interaction.request.kind === 'choice'; i++) {
    const opts = sessionOptions(r)
    const pick =
      opts.find(o => o.labelKey === 'actions.stables.name') ?? opts.find(o => o.sourceCard === 'G023_Woodwork')
    if (!pick) throw Error(JSON.stringify(opts))
    r = ok(s.resolveChoice(0, pick.value))
  }
  expect(r.state.players.map(p => p.resources.food)).toEqual([11, 13])
  ok(s.commitSelectionChoice(0, { stables: [{ row: 0, col: 2 }] }))
  r = ok(s.commitSelectionChoice(0, { edges: ['H-0-1', 'H-1-1', 'V-0-1', 'V-0-2'] }))
  expect(r.state.players[0]!.resources).toMatchObject({ wood: 0, sheep: 1 })
  expect(r.state.players[0]!.stableTiles).toHaveLength(1)
})
