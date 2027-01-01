import { afterEach, describe, expect, it } from 'vitest'
import type { CardImpl } from '../../shared/cards/registry'
import type { CardListenerAction } from '../../shared/cards/listener-contract'
import { countCanalsBuilt, getActionCanalOperations } from '../../shared/cards/helpers/canal-events'
import { getPlantedFruitTreeTiles } from '../../shared/cards/helpers/fruit-tree-events'
import { irrigationVariants } from './_helpers/irrigation-fixtures'
import { loadTestCardImpls } from './_helpers/session-fixtures'
import { at, buildCanals, disposeIrrigationSessions, expectTurnEnd, farmer, irrigationGame, pickTiles, tree } from './_helpers/irrigation-card-session'
import { ok } from './_helpers/single-card-session'

const TEST_CARD = 'C049_BeerStall'
afterEach(disposeIrrigationSessions)

const recorder = (action: CardListenerAction, scope: 'player' | 'opponent' = 'player'): Record<string, CardImpl> => ({
  [TEST_CARD]: {
    listeners: (['before', 'immediatelyAfter', 'after'] as const).map(phase => ({
      id: `test-${action}-${phase}`, cardIds: [TEST_CARD], actions: [action], phases: [phase], scope,
      handler: context => {
        const operations = getActionCanalOperations(context)
        return {
          sourceCard: TEST_CARD,
          flow: {
            type: 'leaf', actionId: 'special-effect', sourceCard: TEST_CARD, targetPlayerId: (context.ownerPlayer ?? context.player).id,
            params: {
              kind: 'set-extra-data', key: phase,
              value: {
                origin: (context.actionContext?.sourceLocation as { spaceId?: string } | undefined)?.spaceId,
                built: countCanalsBuilt(context),
                edges: operations.flatMap(({ edges }) => [...edges]),
                standing: operations.map(({ before, after }) => [before.canals?.length, after.canals?.length]),
                planted: getPlantedFruitTreeTiles(context),
                trees: context.player.fruitTrees?.length,
              },
            },
          },
        }
      },
    })),
    reaches: [],
  },
})

describe.each(irrigationVariants)('Irrigation actions that cards react to: %s', (_name, options) => {
  const game = (action: CardListenerAction, scope?: 'opponent') => loadTestCardImpls(irrigationGame((state, player) => {
    state.players[scope ? 1 : 0]!.minorPlayed = [TEST_CARD]
    Object.assign(player.resources, { wood: 3, fruit: 2 })
    player.canals = ['H-2-4']
    player.fruitTrees = [tree(2, 4)]
  }, options), recorder(action, scope))
  const notes = (session: ReturnType<typeof game>, seat = 0) => {
    const { before, immediatelyAfter, after } = farmer(session, seat).cardStates[TEST_CARD]?.extraData ?? {}
    return { before, immediatelyAfter, after }
  }

  it('build-canals tells which canals were built, before, immediately after and after', () => {
    const session = game('build-canals')
    expectTurnEnd(buildCanals(session, ['H-1-4', 'V-0-4']))
    const receipt = { origin: 'irrigation', built: 2, edges: ['H-1-4', 'V-0-4'], standing: [[1, 3]], planted: [], trees: 1 }
    expect(notes(session)).toEqual({
      before: { ...receipt, built: 0, edges: [], standing: [] }, immediatelyAfter: receipt, after: receipt,
    })
    ok(session.undoAction())
    expect(notes(session)).toEqual({})
  })

  it('plant-fruit-trees tells which trees were planted and on which space', () => {
    const session = game('plant-fruit-trees')
    ok(session.takeAction(0, 'fruit-utilization'))
    expectTurnEnd(pickTiles(session, [at(1, 4), at(0, 4)]))
    const receipt = { origin: 'fruit-utilization', built: 0, edges: [], standing: [], planted: [at(1, 4), at(0, 4)], trees: 3 }
    expect(notes(session)).toEqual({ before: { ...receipt, planted: [], trees: 1 }, immediatelyAfter: receipt, after: receipt })
  })

  it('a card can react to the canals of another player', () => {
    const session = game('build-canals', 'opponent')
    expectTurnEnd(buildCanals(session, ['H-1-4']))
    expect(notes(session)).toEqual({})
    expect(notes(session, 1)).toMatchObject({ before: { built: 0 }, immediatelyAfter: { built: 1 }, after: { built: 1 } })
  })
})
