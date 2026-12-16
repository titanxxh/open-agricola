import assert from 'node:assert/strict'
import { afterEach, describe, expect, it } from 'vitest'
import type { Field, GameState, PlayerState } from '../../shared/contract/types'
import { markAllWorkersUsed } from '../../shared/domain/player'
import type { GameSession } from '../game/authoritative-session'
import { choose, playImprovement } from './_helpers/card-play-lifecycle'
import { autoAdvanceRoundEnd } from './_helpers/round-end'
import { createWorkSession } from './_helpers/session-fixtures'
import { orderReactionsManually } from './_helpers/trigger-select'

const MAZE = 'CFL022_CornMaze'
const TRAPPIST = 'CFL027_TrappistBeer'
const LUNCHTIME = 'E058_LunchtimeBeer'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

function setup(configure: (state: GameState, owner: PlayerState) => void) {
  const session = createWorkSession({ seed: 2204, configure: state => {
    for (const player of state.players) player.resources.food = 8
    configure(state, state.players[0]!)
  } })
  sessions.push(session)
  return session
}

const field = (row: number, col: number, ...crops: ('grain' | 'vegetable')[]): Field =>
  ({ row, col, stacks: crops.map(kind => ({ kind, remaining: 2 })) })

function cardField(owner: PlayerState) {
  owner.occupationPlayed.push('B113_PatchCaregiver')
  owner.cardStates.B113_PatchCaregiver = { extraData: { cardFieldStacks: [{ crop: 'grain', remaining: 2 }] } }
}

describe(MAZE, () => {
  it.each([
    { layout: 'grain square', last: field(1, 2, 'grain'), reward: 1 },
    { layout: 'grain below vegetables', last: field(1, 2, 'grain', 'vegetable'), reward: 1 },
    { layout: 'separate fourth grain field', last: field(1, 4, 'grain'), reward: 0 },
    { layout: 'vegetables in the fourth corner', last: field(1, 2, 'vegetable'), reward: 0 },
  ])('starts the next round with the correct reward for $layout', ({ last, reward }) => {
    const session = setup((state, owner) => {
      state.round = 2
      owner.minorPlayed = [MAZE, 'CFL001_FarmCart']
      owner.fields = [field(0, 1, 'grain'), field(0, 2, 'grain'), field(1, 1, 'grain'), last]
      cardField(owner)
      for (const player of state.players) markAllWorkersUsed(state, player)
    })
    const result = autoAdvanceRoundEnd(session)
    expect(result.state.round).toBe(3)
    expect(result.interaction.stateId).toBe('idle')
    expect(result.state.players[0]!.resources).toMatchObject({ wood: reward, reed: reward })
    expect(result.state.events.filter(event => event.type === 'resource.moved' && event.sourceCardId === MAZE))
      .toEqual(reward ? [expect.objectContaining({ round: 3, resources: { wood: 1, reed: 1 } })] : [])
  })

  it('keeps the round-start reward when Scholar plays Bumper Crop before Corn Maze resolves', () => {
    const scholar = 'B097_Scholar'
    const bumperCrop = 'E025_BumperCrop'
    const session = setup((state, owner) => {
      state.round = 2
      orderReactionsManually(state)
      owner.houseType = 'stone'
      owner.minorPlayed = [MAZE]
      owner.occupationPlayed = [scholar]
      owner.minorHand = [bumperCrop]
      owner.fields = [field(0, 1, 'grain'), field(0, 2, 'grain'), field(1, 1, 'grain'), field(1, 2, 'grain')]
      owner.fields[0]!.stacks[0]!.remaining = 1
      for (const player of state.players) markAllWorkersUsed(state, player)
    })

    const afterScholar = choose(session, session.performRoundEnd(), scholar)
    expect(afterScholar.state.players[0]!.minorPlayed).toContain(bumperCrop)
    expect(afterScholar.state.players[0]!.fields[0]!.stacks).toEqual([])
    const afterMaze = choose(session, afterScholar, MAZE)
    expect(afterMaze.state.players[0]!.resources).toMatchObject({ grain: 4, wood: 1, reed: 1 })
    const result = choose(session, afterMaze, '__pass__')
    expect(result.interaction.stateId).toBe('idle')
    expect(result.state.events).toContainEqual(expect.objectContaining({
      type: 'resource.moved', round: 3, sourceCardId: MAZE, resources: { wood: 1, reed: 1 },
    }))
  })

  it('counts a planted card field towards the prerequisite and charges two food', () => {
    const session = setup((_state, owner) => {
      owner.fields = [field(0, 1, 'grain')]
      cardField(owner)
      owner.minorHand = [MAZE]
    })
    const result = playImprovement(session, MAZE, 'meeting-place')
    expect(result.state.players[0]!.minorPlayed).toContain(MAZE)
    expect(result.state.players[0]!.resources.food).toBe(6)
    expect(result.scores[0]!.categories.find(category => category.key === 'cards')?.entries)
      .toContainEqual(expect.objectContaining({ cardId: MAZE, score: 0 }))
    expect(result.state.events).toContainEqual(expect.objectContaining({
      type: 'resource.paid', resources: { food: 2 }, sourceCardId: MAZE,
    }))
  })

  it('excludes Corn Maze from playable minors with only one grain field', () => {
    const session = setup((_state, owner) => {
      owner.fields = [field(0, 1, 'grain', 'vegetable')]
      owner.resources.wood = 2
      owner.minorHand = [MAZE, TRAPPIST, 'E080_RockGarden', 'A057_MilkingParlor']
    })
    const meeting = session.takeAction(0, 'meeting-place')
    assert(meeting.interaction.stateId === 'wait')
    const branch = meeting.interaction.request.options?.find(option => option.value.startsWith('action-improvement-'))
    assert(branch)
    const menu = choose(session, meeting, branch.value)
    assert(menu.interaction.stateId === 'wait')
    const offered = menu.interaction.request.options?.map(option => option.value)
    expect(offered).toContain('E080_RockGarden')
    expect(offered).toContain('A057_MilkingParlor')
    expect(offered).not.toContain(TRAPPIST)
    expect(offered).not.toContain(MAZE)
    expect(session.resolveChoice(0, MAZE).ok).toBe(false)
    expect(session.state.players[0]!.resources.food).toBe(8)
  })

  it.each([LUNCHTIME, TRAPPIST])('applies the harvest ruling with %s in round four', beer => {
    const session = setup((state, owner) => {
      state.round = 4
      owner.minorPlayed = [MAZE, beer]
      owner.fields = [field(0, 1, 'grain')]
      owner.resources.grain = 1
      for (const player of state.players) markAllWorkersUsed(state, player)
    })
    const result = autoAdvanceRoundEnd(session, { onChoice: (interaction, current) => {
      expect(beer).toBe(TRAPPIST)
      expect(interaction.sourceCard).toBe(TRAPPIST)
      const accept = interaction.request.options?.find(option => option.value !== '__skip__')
      assert(accept)
      return current.resolveChoice(interaction.playerIndex, accept.value)
    } })
    const owner = result.state.players[0]!
    expect(result.state.round).toBe(5)
    expect(result.interaction.stateId).toBe('idle')
    if (beer === TRAPPIST) {
      expect(owner.resources).toMatchObject({ grain: 0, food: 8 })
      expect(owner.fields[0]!.stacks[0]!.remaining).toBe(2)
      expect(result.state.events).toContainEqual(expect.objectContaining({
        type: 'resource.paid', round: 4, sourceCardId: TRAPPIST, resources: { grain: 1 },
      }))
    } else {
      expect(owner.resources).toMatchObject({ grain: 2, food: 4 })
      expect(owner.fields[0]!.stacks[0]!.remaining).toBe(1)
    }
  })
})
