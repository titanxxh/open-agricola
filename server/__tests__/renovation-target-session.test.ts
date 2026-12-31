import { describe, expect, it, onTestFinished } from 'vitest'
import { GameSession } from '../game/authoritative-session'
import { rehydrateState, serializeSessionSnapshot } from '../../shared/session/serialization'
import { createWorkSession, forkSession } from './_helpers/session-fixtures'
import { sessionOptions } from './_helpers/card-regression-session'
import { resolveNonSkipChoice } from './_helpers/trigger-select'

const paths = [
  { rooms: 2, stone: 2, card: 'A087_Conservator' },
  { rooms: 5, stone: 3, card: 'C013_WoodSlideHammer' },
] as const

const setup = ({ rooms, stone, card }: typeof paths[number], clay: number, reed: number) => {
  const session = createWorkSession({ seed: 2456, configure: state => {
    state.round = 14
    const player = state.players[0]!
    player.minorPlayed = ['D014_HammerCrusher']
    if (card === 'C013_WoodSlideHammer') player.minorPlayed.push(card)
    else player.occupationPlayed.push(card)
    player.rooms = rooms
    player.roomTiles = Array.from({ length: rooms }, (_, i) => ({ row: (i + 1) % 3, col: Math.floor(i / 3) }))
    Object.assign(player.resources, { wood: 5, clay, reed, stone })
  } })
  onTestFinished(() => session.dispose())
  return session
}

describe('renovation target precedes before reactions', () => {
  for (const space of ['house-redevelopment', 'farm-redevelopment']) {
    it.each(paths)(`selects stone before Hammer Crusher on ${space} with $card`, path => {
      const { rooms, stone } = path
      const session = setup(path, rooms, 1)
      const menu = session.takeAction(0, space)
      expect(sessionOptions(menu).map(o => o.value)).toEqual(['clay', 'stone'])
      expect(menu.state.players[0]!.resources).toMatchObject({ clay: rooms, reed: 1, stone })
      const offer = session.resolveChoice(0, 'stone')
      expect(offer.state.players[0]).toMatchObject({
        houseType: 'wood', resources: { clay: rooms + 2, reed: 2, stone },
      })
      expect(offer.interaction).toMatchObject({ sourceCard: 'D014_HammerCrusher' })
      const restored = forkSession(session)
      onTestFinished(() => restored.dispose())
      const result = restored.resolveChoice(0, '__skip__')
      expect(result.state.players[0]).toMatchObject({
        houseType: 'stone', resources: { clay: rooms + 2, reed: 1, stone: 0 },
      })
      expect(result.state.events.filter(e => e.type === 'farm.renovated')).toHaveLength(1)
    })

    it.each(paths)(`uses the awarded reed for the only target on ${space} with $card`, path => {
      const result = setup(path, 0, 0).takeAction(0, space)
      expect(result.ok, result.error).toBe(true)
      expect(result.state.players[0]).toMatchObject({
        houseType: 'stone', resources: { clay: 2, reed: 0, stone: 0 },
      })
    })
  }

  it('keeps the clay choice free of Hammer Crusher rewards after restoring the menu', () => {
    const session = setup(paths[0], 2, 1)
    session.takeAction(0, 'house-redevelopment')
    const restored = forkSession(session)
    onTestFinished(() => restored.dispose())
    const choices: (string | undefined)[] = []
    restored.actionHooks.register({
      id: 'test:renovation-target', actions: ['renovate-house'], phases: ['after'],
      handler: ({ choice }) => { choices.push(choice) },
    })
    const result = restored.resolveChoice(0, 'clay')
    expect(choices).toEqual(['clay'])
    expect(result.state.players[0]).toMatchObject({
      houseType: 'clay', resources: { clay: 0, reed: 0, stone: 2 },
    })
  })

  it('undoes the stone reward with the target and allows a fresh clay choice', () => {
    const session = setup(paths[0], 2, 1)
    session.takeAction(0, 'house-redevelopment')
    const offer = session.resolveChoice(0, 'stone')
    expect(offer.state.players[0]!.resources).toMatchObject({ clay: 4, reed: 2 })
    const menu = session.undoStep()
    expect(sessionOptions(menu).map(o => o.value)).toEqual(['clay', 'stone'])
    expect(menu.state.players[0]!.resources).toMatchObject({ clay: 2, reed: 1 })
    const result = session.resolveChoice(0, 'clay')
    expect(result.state.players[0]).toMatchObject({
      houseType: 'clay', resources: { clay: 0, reed: 0, stone: 2 },
    })
  })

  it('keeps the stone target through a wooden room build in a selected XOR branch', () => {
    const session = createWorkSession({ seed: 2456, options: { playerCount: 5 }, configure: state => {
      state.round = 14
      const player = state.players[0]!
      player.occupationPlayed = ['B171_GreenhouseBuilder', 'A087_Conservator']
      player.minorPlayed = ['D014_HammerCrusher']
      Object.assign(player.resources, { wood: 5, clay: 3, reed: 2, stone: 3 })
    } })
    onTestFinished(() => session.dispose())
    const branches = session.takeAction(0, 'B171_GreenhouseBuilder')
    const branch = sessionOptions(branches).find(o => o.labelKey === 'actions.house-redevelopment.name')!
    const menu = session.resolveChoice(0, branch.value)
    expect(sessionOptions(menu).map(o => o.value)).toEqual(['clay', 'stone'])
    const offer = session.resolveChoice(0, 'stone')
    const build = resolveNonSkipChoice(session, offer)
    expect(build.interaction).toMatchObject({ request: { kind: 'farm-select' } })
    const result = session.commitSelectionChoice(0, { rooms: [{ row: 0, col: 0 }] })
    expect(result.ok, result.error).toBe(true)
    expect(result.state.players[0]).toMatchObject({
      houseType: 'stone', rooms: 3, resources: { wood: 0, clay: 5, reed: 0, stone: 0 },
    })
  })

  it('restores a legacy target menu after Remodeler has already been offered', () => {
    const session = setup(paths[0], 2, 1)
    const player = session.state.players[0]!
    player.minorPlayed = []
    player.occupationPlayed.push('CWM042_Remodeler')
    player.stableTiles = [{ row: 0, col: 0 }]
    session.takeAction(0, 'house-redevelopment')
    const snapshot = serializeSessionSnapshot(session.state, session)
    const cursor = snapshot.sessionCursor.engineStackCursor.frames.at(-1)!.engineSnapshot.treeCursor
    const host = cursor.find(node => node.data.actionId === 'renovate-house')!
    host.data.bodyStarted = true
    host.data.beforePhaseResolved = true
    const restored = new GameSession(rehydrateState(JSON.parse(JSON.stringify(snapshot))))
    onTestFinished(() => restored.dispose())
    const result = restored.resolveChoice(0, 'stone')
    expect(result.ok, result.error).toBe(true)
    expect(result.state.players[0]).toMatchObject({
      houseType: 'stone', rooms: 2, resources: { stone: 0, reed: 0 },
    })
  })

  it('lets Remodeler build once after selection and prices all rooms at the chosen tier', () => {
    const session = setup(paths[0], 3, 1)
    const player = session.state.players[0]!
    player.minorPlayed = []
    player.occupationPlayed.push('CWM042_Remodeler')
    player.resources.stone = 3
    const tile = { row: 0, col: 0 }
    player.stableTiles = [tile]
    const menu = session.takeAction(0, 'house-redevelopment')
    expect(sessionOptions(menu).map(o => o.value)).toEqual(['clay', 'stone'])
    const offer = session.resolveChoice(0, 'stone')
    const choice = resolveNonSkipChoice(session, offer)
    expect(choice.interaction).toMatchObject({ request: { kind: 'selection' } })
    expect(session.commitSelectionChoice(0, { positions: [tile] }).ok).toBe(true)
    const result = session.commitSelectionChoice(0, { rooms: [tile] })
    expect(result.state.players[0]).toMatchObject({
      rooms: 3, houseType: 'stone', resources: { clay: 3, reed: 0, stone: 0 },
    })
  })
})
