import { afterEach, describe, expect, it } from 'vitest'
import { GameSession } from '../../../../server/game/authoritative-session'
import { stabilizeRandomHands } from '../../../../server/__tests__/_helpers/stabilize-random-hands'
import type { ActionExecutionContext, ActionSpace } from '../../../contract/types'
import { setWorkersAtHome, workersAvailable } from '../../../domain/player'
import { createInitialPlayerStats } from '../../../session/stats'
import { placeFarmerOnSpaceAction } from '../internal/place-farmer-on-space'

const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const makeCtx = (
  params: Record<string, unknown>,
  options: { enableFarmersOfTheMoor?: boolean; sickWorkerIds?: string[] } = {},
): { session: GameSession; context: ActionExecutionContext } => {
  const session = new GameSession(undefined, undefined, {
    playerCount: 4,
    enableFarmersOfTheMoor: options.enableFarmersOfTheMoor === true,
  })
  sessions.push(session)
  const state = session.getState().state
  stabilizeRandomHands(state.players)
  state.currentPlayerIndex = 0
  state.round = 1
  state.actionSpaces = state.actionSpaces.filter((space) =>
    ['resource-market-4', 'farmland'].includes(space.id),
  )
  const player = state.players[0]!
  const other = state.players[1]!
  setWorkersAtHome(state, player, 2)
  if (options.sickWorkerIds) player.sickWorkerIds = [...options.sickWorkerIds]
  player.stats = createInitialPlayerStats({ isFirstPlayer: true })
  const market = state.actionSpaces.find((space) => space.id === 'resource-market-4')!
  market.takenBy = [{ playerId: other.id, workerId: '1' }]
  return { session, context: {
    actionHooks: session.actionHooks,
    state,
    player,
    space: state.actionSpaces[0] as ActionSpace,
    params,
    sourceCard: 'B178_TagAlong',
  } as ActionExecutionContext }
}

describe('place-farmer-on-space internal action', () => {
  it('places an at-home worker onto an occupied target only when allowOccupied is true', () => {
    const { session: ruleSession1, context: ruleContext1 } = makeCtx({
      spaceId: 'resource-market-4',
      sourceCard: 'B178_TagAlong',
    })
    const blocked = ruleSession1.withCtx(() => placeFarmerOnSpaceAction.execute(ruleContext1))
    expect(blocked).toMatchObject({ type: 'fail', errorKey: 'log.placeFarmerFail' })

    const { session: ruleSession2, context: ctx } = makeCtx({
      spaceId: 'resource-market-4',
      allowOccupied: true,
      sourceCard: 'B178_TagAlong',
    })
    const result = ruleSession2.withCtx(() => placeFarmerOnSpaceAction.execute(ctx))

    expect(result.type).toBe('flow')
    if (result.type !== 'flow') return
    expect(result.flow).toMatchObject({
      type: 'leaf',
      actionId: 'resource-market-4',
      expandFlow: true,
      sourceCard: 'B178_TagAlong',
    })
    expect(workersAvailable(ctx.state, ctx.player)).toBe(1)
    expect(ctx.state.actionSpaces.find((space) => space.id === 'resource-market-4')?.takenBy).toEqual([
      { playerId: ctx.state.players[1]!.id, workerId: '1' },
      { playerId: ctx.player.id, workerId: '1' },
    ])
    expect(ctx.player.stats?.placedFarmers).toBe(1)
  })

  it('does not bypass blocked, unavailable, executable, or worker-supply checks', () => {
    for (const mutate of [
      (space: ActionSpace) => { space.blockedBy = [{ playerId: 'p2', workerId: '1', sourceSpaceId: 'linked' }] },
      (space: ActionSpace) => { space.roundAvailable = 2 },
      (space: ActionSpace) => { space.strictCanExecute = true; space.canBeExecutedByPlayer = () => false },
      (_space: ActionSpace, ctx: ActionExecutionContext) => { setWorkersAtHome(ctx.state, ctx.player, 0) },
    ]) {
      const { session: ruleSession3, context: ctx } = makeCtx({
        spaceId: 'resource-market-4',
        allowOccupied: true,
        sourceCard: 'B178_TagAlong',
      })
      const market = ctx.state.actionSpaces.find((space) => space.id === 'resource-market-4')!
      mutate(market, ctx)

      const result = ruleSession3.withCtx(() => placeFarmerOnSpaceAction.execute(ctx))

      expect(result).toMatchObject({ type: 'fail', errorKey: 'log.placeFarmerFail' })
      expect(market.takenBy).toEqual([{ playerId: ctx.state.players[1]!.id, workerId: '1' }])
    }
  })

  it('places a healthy person under Farmers of the Moor even when a sick one has the lower number', () => {
    const { session, context: ctx } = makeCtx(
      { spaceId: 'resource-market-4', allowOccupied: true, sourceCard: 'B178_TagAlong' },
      { enableFarmersOfTheMoor: true, sickWorkerIds: ['1'] },
    )

    const result = session.withCtx(() => placeFarmerOnSpaceAction.execute(ctx))

    expect(result.type).toBe('flow')
    expect(ctx.state.actionSpaces.find((space) => space.id === 'resource-market-4')?.takenBy).toEqual([
      { playerId: ctx.state.players[1]!.id, workerId: '1' },
      { playerId: ctx.player.id, workerId: '2' },
    ])
    expect(ctx.player.sickWorkerIds).toEqual(['1'])
  })

  it('fails without placing anyone under Farmers of the Moor when only sick people are at home', () => {
    const { session, context: ctx } = makeCtx(
      { spaceId: 'resource-market-4', allowOccupied: true, sourceCard: 'B178_TagAlong' },
      { enableFarmersOfTheMoor: true, sickWorkerIds: ['1', '2'] },
    )

    const result = session.withCtx(() => placeFarmerOnSpaceAction.execute(ctx))

    expect(result).toMatchObject({ type: 'fail', errorKey: 'log.placeFarmerFail' })
    expect(ctx.state.actionSpaces.find((space) => space.id === 'resource-market-4')?.takenBy).toEqual([
      { playerId: ctx.state.players[1]!.id, workerId: '1' },
    ])
    expect(workersAvailable(ctx.state, ctx.player)).toBe(2)
    expect(ctx.player.stats?.placedFarmers).toBe(0)
  })
})
