import { afterEach, describe, expect, it } from 'vitest'
import type { PlayerState } from '../../shared/contract/types'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import { deriveVirtualTileCol } from '../../shared/cards/helpers/card-field'
import { cardSession, disposeCardSessions, endRound, field, goodsOf, offersCard, playMinor, settle } from './_helpers/single-card-session'

const id = 'G067_GiantScarecrow'
type Interaction = Extract<SessionResponse['interaction'], { stateId: 'wait' }>
type Answer = (interaction: Interaction, session: GameSession) => SessionResponse | undefined
afterEach(disposeCardSessions)

const grainField = (row: number, col: number, remaining: number) => field(row, col, 'grain', remaining)
const stacks = (r: SessionResponse, seat = 0) => r.state.players[seat]!.fields.map(entry => entry.stacks)
const movedBy = (r: SessionResponse, cardId: string) => r.state.events
  .flatMap(event => event.type === 'resource.moved' && event.sourceCardId === cardId ? [event.resources] : [])

const harvest = (configure: (player: PlayerState, opponent: PlayerState) => void, answer: Answer = () => undefined) => {
  const session = cardSession({ round: 4 }, (player, state) => {
    player.minorPlayed = [id]
    for (const seat of state.players) seat.resources.food = 10
    configure(player, state.players[1]!)
  })
  return endRound(session, answer)
}
const acceptThenPick = (cardId: string, row: number, col: number): Answer => (interaction, session) => {
  if (interaction.sourceCard !== cardId) return undefined
  if (interaction.request.kind === 'selection') return session.commitSelectionChoice(interaction.playerIndex, { positions: [{ row, col }] })
  const option = interaction.request.options?.find(entry => entry.value !== '__skip__')
  return option && session.resolveChoice(interaction.playerIndex, option.value)
}

describe('G067 Giant Scarecrow', () => {
  it('leaves each grain field as it is and takes the grain it would yield from the supply', () => {
    const r = harvest(player => {
      player.fields = [grainField(0, 1, 3), grainField(0, 2, 1), field(1, 1, 'vegetable', 2)]
    })
    expect(stacks(r)).toEqual([[{ kind: 'grain', remaining: 3 }], [{ kind: 'grain', remaining: 1 }], [{ kind: 'vegetable', remaining: 1 }]])
    expect(goodsOf(r)).toMatchObject({ grain: 2, vegetable: 1 })
    expect(movedBy(r, id)).toEqual([{ grain: 2 }])
  })

  it('is not a harvest of that grain, yet the grain still counts as obtained', () => {
    const r = harvest(player => {
      player.minorPlayed = [id, 'D065_GrainSieve']
      player.occupationPlayed = ['C120_AgriculturalLabourer']
      player.cardStates = { C120_AgriculturalLabourer: { counters: { clay: 8 } } }
      player.fields = [grainField(0, 1, 3), grainField(0, 2, 3)]
    })
    expect(goodsOf(r)).toMatchObject({ grain: 2, clay: 2 })
    expect(movedBy(r, 'D065_GrainSieve')).toEqual([])
    expect(r.state.players[0]!.stats?.harvestedGrain ?? 0).toBe(0)
  })

  it('takes the extra grain of Scythe Worker from the supply too', () => {
    const r = harvest(player => {
      player.occupationPlayed = ['A112_ScytheWorker']
      player.fields = [grainField(0, 1, 3)]
    }, acceptThenPick('A112_ScytheWorker', 0, 1))
    expect(stacks(r)).toEqual([[{ kind: 'grain', remaining: 3 }]])
    expect(goodsOf(r).grain).toBe(2)
  })

  it('takes every grain of a field reaped with Scythe from the supply', () => {
    const r = harvest(player => {
      player.minorPlayed = [id, 'E073_Scythe']
      player.fields = [grainField(0, 1, 3)]
    }, acceptThenPick('E073_Scythe', 0, 1))
    expect(stacks(r)).toEqual([[{ kind: 'grain', remaining: 3 }]])
    expect(goodsOf(r).grain).toBe(3)
  })

  it('leaves the grain on top of a card field and harvests the vegetable beneath it', () => {
    const r = harvest(player => {
      player.minorPlayed = [id, 'E073_Scythe', 'G071_DualField']
      player.cardStates = {
        G071_DualField: { extraData: { cardFieldStacks: [{ crop: 'grain', remaining: 3, below: [{ crop: 'vegetable', remaining: 1 }] }, null] } },
      }
      player.fields = []
    }, acceptThenPick('E073_Scythe', -1, deriveVirtualTileCol('G071_DualField', 0)))
    expect(r.state.players[0]!.cardStates.G071_DualField?.extraData?.cardFieldStacks).toEqual([{ crop: 'grain', remaining: 3 }, null])
    expect(goodsOf(r)).toMatchObject({ grain: 3, vegetable: 1 })
    expect(movedBy(r, id)).toEqual([{ grain: 3 }])
  })

  it('leaves Grain Thief nothing to choose', () => {
    const r = harvest(player => {
      player.occupationPlayed = ['E112_GrainThief']
      player.fields = [grainField(0, 1, 3)]
    })
    expect(stacks(r)).toEqual([[{ kind: 'grain', remaining: 3 }]])
    expect(goodsOf(r).grain).toBe(1)
  })

  it('also applies in a field phase outside a harvest, counting the grain as obtained once', () => {
    const session = cardSession({ round: 3 }, player => {
      player.minorHand = ['E025_BumperCrop']
      player.minorPlayed = [id]
      player.occupationPlayed = ['C120_AgriculturalLabourer']
      player.cardStates = { C120_AgriculturalLabourer: { counters: { clay: 8 } } }
      player.fields = [grainField(0, 1, 3), grainField(0, 2, 2)]
    })
    const r = settle(session, playMinor(session, 'E025_BumperCrop'))
    expect(r.state.players[0]!.minorPlayed).toContain('E025_BumperCrop')
    expect(stacks(r)).toEqual([[{ kind: 'grain', remaining: 3 }], [{ kind: 'grain', remaining: 2 }]])
    expect(goodsOf(r)).toMatchObject({ grain: 2, clay: 2 })
  })

  it('gives Planter nothing to sow for grain taken in a field phase', () => {
    const session = cardSession({ round: 3 }, player => {
      player.minorHand = ['E025_BumperCrop']
      player.minorPlayed = [id]
      player.occupationPlayed = ['H114_Planter']
      player.fields = [grainField(0, 1, 3), grainField(0, 2, 2), field(1, 1)]
    })
    const r = settle(session, playMinor(session, 'E025_BumperCrop'))
    expect(r.state.players[0]!.minorPlayed).toContain('E025_BumperCrop')
    expect(offersCard(r, 'H114_Planter')).toBe(false)
    expect(stacks(r)).toEqual([[{ kind: 'grain', remaining: 3 }], [{ kind: 'grain', remaining: 2 }], []])
    expect(goodsOf(r).grain).toBe(2)
  })

  it('lets Crop Rotation Field resow with grain taken from the supply in the same harvest', () => {
    const r = harvest(player => {
      player.minorPlayed = [id, 'E070_CropRotationField']
      player.cardStates = { E070_CropRotationField: { extraData: { cardFieldStacks: [{ crop: 'vegetable', remaining: 1 }] } } }
      player.fields = [grainField(0, 1, 2)]
    }, acceptThenPick('E070_CropRotationField', -1, deriveVirtualTileCol('E070_CropRotationField', 0)))
    expect(stacks(r)).toEqual([[{ kind: 'grain', remaining: 2 }]])
    expect(r.state.players[0]!.cardStates.E070_CropRotationField?.extraData?.cardFieldStacks).toEqual([{ crop: 'grain', remaining: 3 }])
    expect(goodsOf(r)).toMatchObject({ grain: 0, vegetable: 1 })
  })

  it("changes only its owner's harvest", () => {
    const r = harvest((player, opponent) => {
      player.minorPlayed = []
      player.fields = [grainField(0, 1, 3)]
      opponent.minorPlayed = [id]
      opponent.fields = [grainField(0, 1, 3)]
    })
    expect([stacks(r, 0), goodsOf(r, 0).grain]).toEqual([[[{ kind: 'grain', remaining: 2 }]], 1])
    expect([stacks(r, 1), goodsOf(r, 1).grain]).toEqual([[[{ kind: 'grain', remaining: 3 }]], 1])
  })
})
