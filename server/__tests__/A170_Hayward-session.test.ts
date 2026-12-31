import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession } from '../game/authoritative-session'
import type { PlayerState } from '../../shared/contract/types'
import { createWorkSession, forkSession } from './_helpers/session-fixtures'
import { sessionOptions } from './_helpers/card-regression-session'
import { assertRejectedUnchanged } from './_helpers/negative-rule-audit'

const CARD_ID = 'A170_Hayward'
const HEDGE_KEEPER = 'A088_HedgeKeeper'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const fenceEdgesForTile = (row: number, col: number) => [
  `H-${row}-${col}`,
  `H-${row + 1}-${col}`,
  `V-${row}-${col}`,
  `V-${row}-${col + 1}`,
]

const setup = (wood = 8, configure?: (owner: PlayerState) => void, playerCount = 5) => {
  const session = createWorkSession({
    options: { playerCount },
    configure: state => {
      state.round = 5
      const owner = state.players[0]!
      owner.resources.wood = wood
      owner.occupationPlayed = [CARD_ID]
      configure?.(owner)
    },
  })
  sessions.push(session)
  return session
}

const findHaywardAnytime = (session: GameSession) =>
  session.getState().interaction.anytimeActions.find((action) => action.sourceCard === CARD_ID)

describe('A170 Hayward', () => {
  it('lets the owner build fences as an anytime action without placing a worker', () => {
    const session = setup()
    const action = findHaywardAnytime(session)
    expect(action).toBeDefined()

    let resp = session.takeAnytimeAction(0, action!.id)

    expect(resp.ok).toBe(true)
    expect(resp.interaction).toMatchObject({
      stateId: 'wait', request: { kind: 'farm-select', farm: { farmType: 'fence' } },
    })

    resp = session.commitSelectionChoice(0, {
      edges: fenceEdgesForTile(1, 1),
    })

    expect(resp.ok).toBe(true)
    expect(resp.state.players[0]!.pastures).toHaveLength(1)
    expect(resp.state.actionSpaces.every((space) =>
      !space.takenBy.some((worker) => worker.playerId === 'p1'),
    )).toBe(true)
  })

  it('does not expose the anytime action when fencing is not legal', () => {
    const session = setup(3)

    expect(findHaywardAnytime(session)).toBeUndefined()
  })

  it.each([2, 5])('offers the anytime build with no wood and lets the owner choose four of five Ash Trees fences (%i players)', playerCount => {
    const session = setup(0, owner => {
      owner.minorPlayed = ['E074_AshTrees']
      owner.cardStates.E074_AshTrees = { counters: { fences: 5 } }
    }, playerCount)
    const action = findHaywardAnytime(session)
    expect(action).toBeDefined()
    const offer = session.takeAnytimeAction(0, action!.id)
    const four = sessionOptions(offer).find(o => o.effectPreview?.kind === 'fenceReserve' && o.effectPreview.amount === 4)
    expect(four).toBeDefined()
    const select = session.resolveChoice(0, four!.value)
    expect(select.interaction).toMatchObject({ request: { kind: 'farm-select' } })
    const built = session.commitSelectionChoice(0, { edges: fenceEdgesForTile(0, 1) })
    expect(built.ok, built.error).toBe(true)
    const owner = built.state.players[0]!
    expect(owner.fenceSegments).toHaveLength(4)
    expect(owner.resources.wood).toBe(0)
    expect(owner.cardStates.E074_AshTrees?.counters?.fences).toBe(1)
  })

  it('does not offer a first pasture with only three Ash Trees fences and no wood', () => {
    const session = setup(0, owner => {
      owner.minorPlayed = ['E074_AshTrees']
      owner.cardStates.E074_AshTrees = { counters: { fences: 3 } }
    }, 2)
    expect(findHaywardAnytime(session)).toBeUndefined()
    assertRejectedUnchanged(session, () => session.takeAnytimeAction(0, 'A170-hayward-anytime-fence'))
  })

  it.each([1, 3])('cannot use Hedge Keeper to open the anytime build with %i wood', wood => {
    const session = setup(wood, owner => owner.occupationPlayed.push(HEDGE_KEEPER))
    expect(findHaywardAnytime(session)).toBeUndefined()
    assertRejectedUnchanged(session, () => session.takeAnytimeAction(0, 'A170-hayward-anytime-fence'))
  })

  it('charges the full cost but still triggers Hedge Master for the actual fences', () => {
    const master = 'CWM026_HedgeMaster'
    const session = setup(4, owner => owner.occupationPlayed.push(HEDGE_KEEPER, master))
    const start = session.takeAnytimeAction(0, findHaywardAnytime(session)!.id)
    expect(start.ok, start.error).toBe(true)
    if (start.interaction.stateId !== 'wait' || !start.interaction.requestKey) throw new Error('Expected fence request')
    const tooMany = { edges: ['H-0-1', 'H-0-2', 'H-1-1', 'H-1-2', 'V-0-1', 'V-0-3'] }
    expect(session.quoteFenceSelection(0, start.interaction.requestKey, tooMany)).toMatchObject({ affordable: false })
    assertRejectedUnchanged(session, () => session.commitSelectionChoice(0, tooMany))
    const legal = { edges: fenceEdgesForTile(0, 1) }
    const built = session.commitSelectionChoice(0, legal)
    expect(built.ok, built.error).toBe(true)
    const owner = built.state.players[0]!
    expect(owner.resources.wood).toBe(0)
    expect(owner.fenceSegments).toHaveLength(4)
    expect(owner.cardStates[master]?.counters?.bonusVp).toBe(1)
    expect(built.state.actionSpaces.every(space => space.takenBy.length === 0)).toBe(true)
  })

  it('allows Rammed Clay to replace wood during a build without a fencing action', () => {
    const session = setup(1, owner => {
      owner.occupationPlayed.push(HEDGE_KEEPER)
      owner.minorPlayed = ['A016_RammedClay']
      owner.resources.clay = 3
    }, 2)
    const start = session.takeAnytimeAction(0, findHaywardAnytime(session)!.id)
    expect(start.ok, start.error).toBe(true)
    const built = session.commitSelectionChoice(0, { edges: fenceEdgesForTile(0, 1) })
    expect(built.ok, built.error).toBe(true)
    expect(built.state.players[0]!.resources).toMatchObject({ wood: 0, clay: 0 })
    expect(built.state.players[0]!.fenceSegments).toHaveLength(4)
  })

  it('restores a pending anytime selection without the old unconditional discount', () => {
    const session = setup(4, owner => owner.occupationPlayed.push(HEDGE_KEEPER), 2)
    const start = session.takeAnytimeAction(0, findHaywardAnytime(session)!.id)
    expect(start.ok, start.error).toBe(true)
    session.state.players[0]!.activeModifiers.push({
      type: 'trade', cardId: HEDGE_KEEPER, appliesTo: ['fencing'], from: {}, to: { wood: 1 }, max: 3,
    })
    const restored = forkSession(session)
    sessions.push(restored)
    const built = restored.commitSelectionChoice(0, { edges: fenceEdgesForTile(0, 1) })
    expect(built.ok, built.error).toBe(true)
    expect(built.state.players[0]!.resources.wood).toBe(0)
    expect(built.state.players[0]!.fenceSegments).toHaveLength(4)
  })

  it.each(['fencing', 'D170_FoldBuilder'])('retains the Hedge Keeper discount on %s', space => {
    const session = setup(1, owner => owner.occupationPlayed.push(HEDGE_KEEPER, 'D170_FoldBuilder'))
    const start = session.takeAction(0, space)
    expect(start.ok, start.error).toBe(true)
    const built = session.commitSelectionChoice(0, { edges: fenceEdgesForTile(0, 1) })
    expect(built.ok, built.error).toBe(true)
    const owner = built.state.players[0]!
    expect(owner.fenceSegments).toHaveLength(4)
    expect(owner.resources).toMatchObject({ wood: 0, sheep: space === 'fencing' ? 0 : 1 })
  })
})
