import { afterEach, describe, expect, it } from 'vitest'
import type { PlayerState } from '../../shared/contract/types'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import { deriveVirtualTileCol } from '../../shared/cards/helpers/card-field'
import { cardSession, disposeCardSessions, endRound, field, goodsOf, playMinor, settle } from './_helpers/single-card-session'

const id = 'H113_Gardener'
type Interaction = Extract<SessionResponse['interaction'], { stateId: 'wait' }>
type Answer = (interaction: Interaction, session: GameSession) => SessionResponse | undefined
afterEach(disposeCardSessions)

const stacks = (r: SessionResponse) => r.state.players[0]!.fields.map(entry => entry.stacks)
const movedBy = (r: SessionResponse, cardId: string) => r.state.events
  .flatMap(event => event.type === 'resource.moved' && event.sourceCardId === cardId ? [event.resources] : [])
const chosen = (r: SessionResponse) => r.state.players[0]!.cardStates[id]?.extraData?.selectedPositions
const buriedVegetable = () => ({ crop: 'grain', remaining: 3, below: [{ crop: 'vegetable', remaining: 1 }] })
const dualField = (r: SessionResponse) => r.state.players[0]!.cardStates.G071_DualField?.extraData?.cardFieldStacks

const harvest = (configure: (player: PlayerState) => void, answer: Answer = () => undefined) => {
  const session = cardSession({ round: 4 }, (player, state) => {
    player.occupationPlayed = [id]
    for (const seat of state.players) seat.resources.food = 10
    configure(player)
  })
  return endRound(session, answer)
}
const choose = (...positions: { row: number; col: number }[]): Answer => (interaction, session) => {
  if (interaction.sourceCard !== id) return undefined
  if (interaction.request.kind === 'selection') {
    expect(interaction.request.selection).toMatchObject({ kind: 'farm-position' })
    return session.commitSelectionChoice(interaction.playerIndex, { positions })
  }
  const option = interaction.request.options?.find(entry => entry.value !== '__skip__')
  return option && session.resolveChoice(interaction.playerIndex, option.value)
}
const decline: Answer = (interaction, session) => interaction.sourceCard === id
  ? session.resolveChoice(interaction.playerIndex, '__skip__')
  : undefined

describe('H113 Gardener', () => {
  it('takes the vegetables of the chosen fields from the supply and harvests the others', () => {
    const r = harvest(player => {
      player.minorPlayed = ['B058_CrackWeeder']
      player.fields = [field(0, 1, 'vegetable', 2), field(0, 2, 'vegetable', 3), field(1, 1, 'grain', 2)]
    }, choose({ row: 0, col: 1 }))
    expect(stacks(r)).toEqual([[{ kind: 'vegetable', remaining: 2 }], [{ kind: 'vegetable', remaining: 2 }], [{ kind: 'grain', remaining: 1 }]])
    expect(goodsOf(r)).toMatchObject({ vegetable: 2, grain: 1 })
    expect(movedBy(r, id)).toEqual([{ vegetable: 1 }])
    expect(movedBy(r, 'B058_CrackWeeder')).toEqual([{ food: 1 }])
    expect(chosen(r)).toEqual([])
  })

  it('harvests every vegetable field when the player declines', () => {
    const r = harvest(player => {
      player.fields = [field(0, 1, 'vegetable', 2), field(0, 2, 'vegetable', 3)]
    }, decline)
    expect(stacks(r)).toEqual([[{ kind: 'vegetable', remaining: 1 }], [{ kind: 'vegetable', remaining: 2 }]])
    expect(movedBy(r, id)).toEqual([])
  })

  it('asks nothing without a vegetable field', () => {
    const r = harvest(player => {
      player.fields = [field(0, 1, 'grain', 2)]
    })
    expect(stacks(r)).toEqual([[{ kind: 'grain', remaining: 1 }]])
    expect(movedBy(r, id)).toEqual([])
  })

  it('asks nothing when the reap takes only the grain above a vegetable', () => {
    const r = harvest(player => {
      player.minorPlayed = ['G071_DualField']
      player.cardStates = { G071_DualField: { extraData: { cardFieldStacks: [buriedVegetable(), null] } } }
      player.fields = []
    })
    expect(dualField(r)).toEqual([{ crop: 'grain', remaining: 2, below: [{ crop: 'vegetable', remaining: 1 }] }, null])
    expect(movedBy(r, id)).toEqual([])
  })

  it('offers a buried vegetable once Scythe reaps the whole field', () => {
    const tile = { row: -1, col: deriveVirtualTileCol('G071_DualField', 0) }
    const scytheThenGardener: Answer = (interaction, session) => {
      if (interaction.request.kind === 'select-trigger') {
        const option = interaction.request.options.find(entry => entry.value !== '__pass__')
        return option && session.resolveChoice(interaction.playerIndex, option.value)
      }
      if (interaction.sourceCard !== 'E073_Scythe') return choose(tile)(interaction, session)
      if (interaction.request.kind === 'selection') return session.commitSelectionChoice(interaction.playerIndex, { positions: [tile] })
      const option = interaction.request.options?.find(entry => entry.value !== '__skip__')
      return option && session.resolveChoice(interaction.playerIndex, option.value)
    }
    const r = harvest(player => {
      player.minorPlayed = ['E073_Scythe', 'G071_DualField']
      player.cardStates = { G071_DualField: { extraData: { cardFieldStacks: [buriedVegetable(), null] } } }
      player.fields = []
    }, scytheThenGardener)
    expect(dualField(r)).toEqual([{ crop: 'vegetable', remaining: 1 }, null])
    expect(goodsOf(r)).toMatchObject({ grain: 3, vegetable: 1 })
    expect(movedBy(r, id)).toEqual([{ vegetable: 1 }])
  })

  it('offers a buried vegetable that Bird Trap makes harvestable', () => {
    const tile = { row: -1, col: deriveVirtualTileCol('G071_DualField', 0) }
    const birdTrapThenGardener: Answer = (interaction, session) => {
      if (interaction.request.kind === 'select-trigger') {
        const option = interaction.request.options.find(entry => entry.value === 'H041_BirdTrap') ?? interaction.request.options.find(entry => entry.value !== '__pass__')
        return option && session.resolveChoice(interaction.playerIndex, option.value)
      }
      if (interaction.sourceCard !== 'H041_BirdTrap') return choose(tile)(interaction, session)
      const option = interaction.request.options?.find(entry => entry.value !== '__skip__')
      return option && session.resolveChoice(interaction.playerIndex, option.value)
    }
    const r = harvest(player => {
      player.minorPlayed = ['H041_BirdTrap', 'G071_DualField']
      player.cardStates = { G071_DualField: { extraData: { cardFieldStacks: [{ crop: 'grain', remaining: 1, below: [{ crop: 'vegetable', remaining: 1 }] }, null] } } }
      player.fields = []
    }, birdTrapThenGardener)
    expect(dualField(r)).toEqual([{ crop: 'vegetable', remaining: 1 }, null])
    expect(goodsOf(r)).toMatchObject({ grain: 1, vegetable: 1 })
    expect(movedBy(r, id)).toEqual([{ vegetable: 1 }])
  })

  it('also applies in a field phase outside a harvest, and the next harvest asks again', () => {
    const session = cardSession({ round: 3 }, (player, state) => {
      player.minorHand = ['E025_BumperCrop']
      player.occupationPlayed = [id]
      player.fields = [field(0, 1, 'grain', 2), field(0, 2, 'grain', 2), field(1, 1, 'vegetable', 2)]
      for (const seat of state.players) seat.resources.food = 10
    })
    let r = playMinor(session, 'E025_BumperCrop')
    for (let step = 0; step < 3 && r.interaction.stateId === 'wait' && r.interaction.sourceCard === id; step += 1) {
      r = settle(session, choose({ row: 1, col: 1 })(r.interaction, session)!)
    }
    expect(r.state.players[0]!.minorPlayed).toContain('E025_BumperCrop')
    expect(stacks(r)).toEqual([[{ kind: 'grain', remaining: 1 }], [{ kind: 'grain', remaining: 1 }], [{ kind: 'vegetable', remaining: 2 }]])
    expect(goodsOf(r)).toMatchObject({ grain: 2, vegetable: 1 })
    expect(chosen(r)).toEqual([])

    endRound(session)
    r = endRound(session, decline)
    expect(r.state.round).toBe(5)
    expect(stacks(r)).toEqual([[], [], [{ kind: 'vegetable', remaining: 1 }]])
  })
})
