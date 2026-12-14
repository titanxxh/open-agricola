import { describe, expect, it, onTestFinished } from 'vitest'
import { createPartialTakeFromSpaceLeaf } from '../../shared/cards/helpers/partial-take'
import type { CollectableResource } from '../../shared/contract/resource-keys'
import { assertRejectedUnchanged } from './_helpers/session-assertions'
import { createWorkSession } from './_helpers/session-fixtures'

const hostId = '__partial_collect_test__'
const targetId = 'reed-bank'
const mattock = 'E077_Mattock'
type Goods = Partial<Record<CollectableResource, number>>

function setup(stock: Goods, request: Goods, hasMattock = false) {
  const session = createWorkSession({ configure(state) {
    const player = state.players[0]!
    player.resources.food = 0
    if (hasMattock) player.minorPlayed = [mattock]
    const target = state.actionSpaces.find(space => space.id === targetId)!
    Object.assign(target.resources, { reed: 0 }, stock)
    state.actionSpaces.push({
      ...target,
      id: hostId,
      takenBy: [],
      resources: { ...target.resources },
      canBeExecutedByPlayer: () => false,
      flow: { type: 'seq', children: [createPartialTakeFromSpaceLeaf({
        sourceCard: '__test_partial_collect__', targetSpaceId: targetId, resources: request,
      })] },
    })
  } })
  onTestFinished(() => session.dispose())
  return session
}

describe('collecting exact quantities from a mixed pile', () => {
  it('takes reed and stone in one acquisition and triggers Mattock once', () => {
    const session = setup({ reed: 3, stone: 3 }, { reed: 2, stone: 2 }, true)
    const response = session.takeAction(0, hostId)
    expect(response.ok, response.error).toBe(true)
    const player = response.state.players[0]!
    expect(player.resources).toMatchObject({ reed: 2, stone: 2, clay: 1 })
    expect(response.state.actionSpaces.find(space => space.id === targetId)?.resources).toMatchObject({ reed: 1, stone: 1 })
    expect(player.stats.resourcesFromBoard).toEqual({ reed: 2, stone: 2 })
    expect(response.state.workPhaseObtainedResources[player.id]).toMatchObject({ reed: 2, stone: 2 })
    const receipts = response.state.events.filter(event => event.type === 'resource.moved' && event.reason === 'collect')
    expect(receipts).toEqual([expect.objectContaining({
      resources: { reed: 2, stone: 2 }, from: { kind: 'actionSpace', spaceId: targetId }, to: { kind: 'player', playerId: player.id },
    })])
  })

  it('rejects the whole take when just one requested good is short', () => {
    const session = setup({ reed: 3, stone: 1 }, { reed: 2, stone: 2 }, true)
    expect(session.getActionAvailability(0)[hostId]).toBe(false)
    assertRejectedUnchanged(session, () => session.takeAction(0, hostId))
  })

  it('takes different quantities of wood and food while leaving the rest on the space', () => {
    const session = setup({ wood: 3, food: 4 }, { wood: 2, food: 1 })
    const response = session.takeAction(0, hostId)
    expect(response.ok, response.error).toBe(true)
    const player = response.state.players[0]!
    expect(player.resources).toMatchObject({ wood: 2, food: 1 })
    expect(response.state.actionSpaces.find(space => space.id === targetId)?.resources).toMatchObject({ wood: 1, food: 3 })
    expect(player.stats.resourcesFromBoard).toEqual({ wood: 2, food: 1 })
    expect(response.state.workPhaseObtainedResources[player.id]).toEqual({ wood: 2 })
  })
})
