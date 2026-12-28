import { afterEach, describe, expect, it } from 'vitest'
import type { PlayerState } from '../../shared/contract/types'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import { cardSession, disposeCardSessions, endRound, field, goodsOf, ok } from './_helpers/single-card-session'

const id = 'G116_VineyardLabor'
type Interaction = Extract<SessionResponse['interaction'], { stateId: 'wait' }>
afterEach(disposeCardSessions)

const sowSession = (configure: (player: PlayerState) => void) => cardSession({ round: 2, reveal: ['grain-utilization'] }, (player) => {
  player.occupationPlayed = [id]
  player.fields = [field(0, 1), field(0, 2), field(1, 1)]
  configure(player)
})
const sowCrops = (r: SessionResponse) => {
  const interaction = r.interaction
  if (interaction.stateId !== 'wait' || interaction.request.kind !== 'farm-select' || interaction.request.farm.farmType !== 'sow') {
    throw new Error('expected a sow selection: ' + JSON.stringify(interaction))
  }
  return interaction.request.farm.selectableFields.map(entry => [...entry.allowedCrops].sort())
}
const stacks = (r: SessionResponse) => r.state.players[0]!.fields.map(entry => entry.stacks)
const movedBy = (r: SessionResponse, cardId: string) => r.state.events
  .flatMap(event => event.type === 'resource.moved' && event.sourceCardId === cardId ? [event.resources] : [])

const harvest = (configure: (player: PlayerState) => void, onChoice?: (interaction: Interaction, session: GameSession) => SessionResponse | undefined) => {
  const session = cardSession({ round: 4 }, (player, state) => {
    player.occupationPlayed = [id]
    for (const seat of state.players) seat.resources.food = 10
    configure(player)
  })
  return endRound(session, onChoice)
}

describe('G116 Vineyard Labor', () => {
  it('gives 1 wood and 1 food before a sow and sows wood and food like grain', () => {
    const session = sowSession(player => { player.resources.grain = 1 })
    const offered = ok(session.takeAction(0, 'grain-utilization'))
    expect(goodsOf(offered)).toMatchObject({ grain: 1, wood: 1, food: 1 })
    expect(movedBy(offered, id)).toEqual([{ wood: 1, food: 1 }])
    expect(sowCrops(offered)).toEqual([['food', 'grain', 'wood'], ['food', 'grain', 'wood'], ['food', 'grain', 'wood']])
    const sown = ok(session.commitSelectionChoice(0, {
      crops: [{ row: 0, col: 1, crop: 'grain' }, { row: 0, col: 2, crop: 'wood' }, { row: 1, col: 1, crop: 'food' }],
    }))
    expect(stacks(sown)).toEqual([[{ kind: 'grain', remaining: 3 }], [{ kind: 'wood', remaining: 3 }], [{ kind: 'food', remaining: 3 }]])
    expect(goodsOf(sown)).toMatchObject({ grain: 0, wood: 0, food: 0 })
  })

  it('opens a sow without seeds, because the wood and food come first', () => {
    const session = sowSession(() => {})
    const offered = ok(session.takeAction(0, 'grain-utilization'))
    expect(sowCrops(offered)).toEqual([['food', 'wood'], ['food', 'wood'], ['food', 'wood']])
  })

  it('gives nothing when there is nothing to sow in', () => {
    const session = sowSession(player => {
      player.fields = [field(0, 1, 'grain', 2)]
      player.resources.grain = 1
    })
    const before = structuredClone(session.state.players[0]!.resources)
    expect(session.takeAction(0, 'grain-utilization').ok).toBe(false)
    expect(session.state.players[0]!.resources).toEqual(before)
  })

  it('lets only its owner sow wood and food', () => {
    const session = sowSession(() => {})
    const food = { crops: [{ row: 0, col: 1, crop: 'food' }] }
    session.state.players[1]!.fields = [field(0, 1)]
    session.state.players[1]!.resources.food = 1
    session.state.players[0]!.resources.food = 1
    expect(session.validateFarmChoice('sow', 'p1', food)).toMatchObject({ valid: true })
    expect(session.validateFarmChoice('sow', 'p2', food)).toMatchObject({ valid: false, error: 'INVALID_CROP' })
  })

  it('harvests wood and food fields like grain fields, and grain-only effects ignore them', () => {
    const r = harvest(player => {
      player.minorPlayed = ['D065_GrainSieve']
      player.fields = [field(0, 1, 'grain', 2), { row: 0, col: 2, stacks: [{ kind: 'food', remaining: 3 }] }, { row: 1, col: 1, stacks: [{ kind: 'wood', remaining: 3 }] }]
    })
    expect(stacks(r)).toEqual([[{ kind: 'grain', remaining: 1 }], [{ kind: 'food', remaining: 2 }], [{ kind: 'wood', remaining: 2 }]])
    expect(goodsOf(r)).toMatchObject({ grain: 1, wood: 1 })
    expect(r.state.events.filter(event => event.type === 'resource.moved' && event.reason === 'reap')
      .map(event => event.type === 'resource.moved' ? event.resources : {})).toEqual(expect.arrayContaining([{ food: 1 }, { wood: 1 }]))
    expect(movedBy(r, 'D065_GrainSieve')).toEqual([])
  })

  it.each([[true, false], [false, true]])('counts the wood field toward harvest wood needs (wood field %s, offers a wood purchase %s)', (woodField, offered) => {
    let purchaseOffered = false
    harvest(player => {
      player.occupationPlayed = [id, 'C098_CubeCutter', 'C105_BasketCarrier']
      player.fields = woodField ? [{ row: 0, col: 1, stacks: [{ kind: 'wood', remaining: 3 }] }] : [field(0, 1)]
    }, (interaction, session) => {
      if (interaction.spaceId !== '__stage:harvestPrepWindow') return undefined
      purchaseOffered ||= (interaction.request.options ?? []).some(option => option.sourceCard === 'C105_BasketCarrier')
      return session.resolveChoice(interaction.playerIndex, 'cancel')
    })
    expect(purchaseOffered).toBe(offered)
  })
})
