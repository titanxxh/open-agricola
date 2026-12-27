import { afterEach, describe, expect, it } from 'vitest'
import type { PlayerState } from '../../shared/contract/types'
import { deriveVirtualTileCol, getLogicalFields } from '../../shared/cards/helpers/card-field'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import { accept, cardSession, disposeCardSessions, field, goodsOf, offersCard, ok, playMinor, skip, waiting } from './_helpers/single-card-session'

const id = 'H065_Scarecrow'
const rotationField = 'E070_CropRotationField'
const dualField = 'G071_DualField'
const dualSlots = [0, 1].map(index => ({ row: -1, col: deriveVirtualTileCol(dualField, index) }))
const cardFieldStacks = (r: SessionResponse, cardId: string) =>
  getLogicalFields(r.state.players[0]!).find(entry => entry.sourceCard === cardId)?.stacks
afterEach(disposeCardSessions)

const start = (configure: (player: PlayerState) => void) => cardSession({ round: 3, reveal: ['grain-utilization'] }, player => {
  player.minorPlayed = [id]
  player.fields = [field(0, 1), field(0, 2)]
  configure(player)
})
const sowWith = (session: GameSession, crops: { row: number; col: number; crop: 'grain' | 'vegetable' }[]) => {
  let r = ok(session.takeAction(0, 'grain-utilization'))
  for (let step = 0; step < 3 && waiting(r).request.kind === 'choice'; step += 1) {
    r = ok(session.resolveChoice(0, waiting(r).request.options!.find(option => option.value !== '__skip__')!.value))
  }
  expect(waiting(r).request.kind).toBe('farm-select')
  return ok(session.commitSelectionChoice(0, { crops }))
}
const grainOn = (r: SessionResponse, row: number, col: number) =>
  r.state.players[0]!.fields.find(entry => entry.row === row && entry.col === col)?.stacks

describe('H065 Scarecrow', () => {
  it('pays one wood to sow grain a second time on the field it just sowed', () => {
    const session = start(player => Object.assign(player.resources, { grain: 2, wood: 1 }))
    const offered = sowWith(session, [{ row: 0, col: 1, crop: 'grain' }])
    expect(waiting(offered).sourceCard).toBe(id)
    const r = accept(session, offered)
    expect(grainOn(r, 0, 1)).toEqual([{ kind: 'grain', remaining: 6 }])
    expect(goodsOf(r)).toMatchObject({ grain: 0, wood: 0 })
    expect(offersCard(r, id)).toBe(false)
    expect(r.state.events.flatMap(event => event.type === 'farm.sown' ? event.sows : []))
      .toEqual([0, 1].map(() => expect.objectContaining({ location: expect.objectContaining({ row: 0, col: 1 }), crop: 'grain', added: 3 })))
  })

  it('sows the second time in exactly one of the fields it just sowed', () => {
    const session = start(player => Object.assign(player.resources, { grain: 3, wood: 1 }))
    const selecting = accept(session, sowWith(session, [{ row: 0, col: 1, crop: 'grain' }, { row: 0, col: 2, crop: 'grain' }]))
    const { request } = waiting(selecting)
    expect(request.kind === 'farm-select' && request.farm.farmType === 'sow' ? request.farm.selectableFields.map(entry => entry.tile) : [])
      .toEqual([{ row: 0, col: 1 }, { row: 0, col: 2 }])
    expect(session.commitSelectionChoice(0, { crops: [{ row: 0, col: 1, crop: 'grain' }, { row: 0, col: 2, crop: 'grain' }] }).ok).toBe(false)
    const r = ok(session.commitSelectionChoice(0, { crops: [{ row: 0, col: 2, crop: 'grain' }] }))
    expect([grainOn(r, 0, 1), grainOn(r, 0, 2)]).toEqual([[{ kind: 'grain', remaining: 3 }], [{ kind: 'grain', remaining: 6 }]])
    expect(goodsOf(r)).toMatchObject({ grain: 0, wood: 0 })
  })

  it('sows twice on an empty card field', () => {
    const session = start(player => {
      player.minorPlayed = [id, rotationField]
      player.fields = []
      Object.assign(player.resources, { grain: 2, wood: 1 })
    })
    const slot = { row: -1, col: deriveVirtualTileCol(rotationField, 0) }
    const r = accept(session, sowWith(session, [{ ...slot, crop: 'grain' }]))
    expect(getLogicalFields(r.state.players[0]!).find(entry => entry.sourceCard === rotationField)?.stacks)
      .toEqual([{ kind: 'grain', remaining: 6 }])
    expect(goodsOf(r)).toMatchObject({ grain: 0, wood: 0 })
  })

  it('treats a two-slot card field that was empty as one empty field', () => {
    const session = start(player => {
      player.minorPlayed = [id, dualField]
      player.fields = []
      Object.assign(player.resources, { grain: 3, wood: 1 })
    })
    const selecting = accept(session, sowWith(session, dualSlots.map(tile => ({ ...tile, crop: 'grain' as const }))))
    const { request } = waiting(selecting)
    expect(request.kind === 'farm-select' && request.farm.farmType === 'sow' ? request.farm.selectableFields.map(entry => entry.tile) : [])
      .toEqual(dualSlots)
    const r = ok(session.commitSelectionChoice(0, { crops: [{ ...dualSlots[1]!, crop: 'grain' }] }))
    expect(cardFieldStacks(r, dualField)).toEqual([{ kind: 'grain', remaining: 3 }, { kind: 'grain', remaining: 6 }])
    expect(goodsOf(r)).toMatchObject({ grain: 0, wood: 0 })
  })

  it('does not count a card field that already held a crop as empty', () => {
    const session = start(player => {
      player.minorPlayed = [id, dualField]
      player.fields = []
      player.cardStates[dualField] = { extraData: { cardFieldStacks: [{ crop: 'vegetable', remaining: 2 }, null] } }
      Object.assign(player.resources, { grain: 2, wood: 1 })
    })
    const r = sowWith(session, [{ ...dualSlots[1]!, crop: 'grain' }])
    expect(cardFieldStacks(r, dualField)).toEqual([{ kind: 'vegetable', remaining: 2 }, { kind: 'grain', remaining: 3 }])
    expect(offersCard(r, id)).toBe(false)
  })

  it('keeps the wood when the player declines', () => {
    const session = start(player => Object.assign(player.resources, { grain: 2, wood: 1 }))
    const r = skip(session, sowWith(session, [{ row: 0, col: 1, crop: 'grain' }]))
    expect(grainOn(r, 0, 1)).toEqual([{ kind: 'grain', remaining: 3 }])
    expect(goodsOf(r)).toMatchObject({ grain: 1, wood: 1 })
  })

  it('stays silent after a vegetable sow, without wood, or without grain left', () => {
    const vegetable = start(player => Object.assign(player.resources, { grain: 1, vegetable: 1, wood: 1 }))
    expect(offersCard(sowWith(vegetable, [{ row: 0, col: 1, crop: 'vegetable' }]), id)).toBe(false)

    const noWood = start(player => Object.assign(player.resources, { grain: 2 }))
    expect(offersCard(sowWith(noWood, [{ row: 0, col: 1, crop: 'grain' }]), id)).toBe(false)

    const noGrain = start(player => Object.assign(player.resources, { grain: 1, wood: 1 }))
    expect(offersCard(sowWith(noGrain, [{ row: 0, col: 1, crop: 'grain' }]), id)).toBe(false)
  })

  it('needs one empty field to be played', () => {
    const played = cardSession({ round: 3 }, player => {
      player.minorHand = [id]
      player.fields = [field(0, 1)]
    })
    expect(playMinor(played, id).state.players[0]!.minorPlayed).toContain(id)

    const blocked = cardSession({ round: 3 }, player => {
      player.minorHand = [id]
      player.minorPlayed = [dualField]
      player.cardStates[dualField] = { extraData: { cardFieldStacks: [{ crop: 'grain', remaining: 2 }, null] } }
      player.fields = [field(0, 1, 'grain', 2)]
    })
    expect(playMinor(blocked, id).state.players[0]!.minorPlayed).not.toContain(id)
  })
})
