import { afterEach, describe, expect, it } from 'vitest'
import type { PlayerState } from '../../shared/contract/types'
import { createWorkSession } from './_helpers/session-fixtures'
import { sessionOptions } from './_helpers/card-regression-session'

const MASON = 'C169_FastMason'
const sessions: ReturnType<typeof createWorkSession>[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

function collect(
  material: 'clay' | 'stone',
  amount: number,
  configure: (player: PlayerState) => void,
  playerCount = 5,
) {
  const space = material === 'clay' ? 'clay-pit' : 'western-quarry'
  const session = createWorkSession({
    options: { playerCount },
    configure: state => {
      state.round = 10
      const player = state.players[0]!
      player.occupationPlayed = [MASON]
      player.houseType = material === 'clay' ? 'wood' : 'clay'
      Object.assign(player.resources, { clay: 0, stone: 0, reed: 0, food: 0, wood: 0 })
      configure(player)
      state.actionSpaces.find(entry => entry.id === space)!.resources[material] = amount
    },
  })
  sessions.push(session)
  const offer = session.takeAction(0, space)
  expect(offer.ok, offer.error).toBe(true)
  const accept = () => {
    expect(offer.interaction).toMatchObject({ stateId: 'wait', sourceCard: MASON })
    const choices = sessionOptions(offer)
    expect(choices.some(option => option.value === '__skip__')).toBe(true)
    const choice = choices.find(option => option.value !== '__skip__')!
    const result = session.resolveChoice(0, choice.value)
    expect(result.ok, result.error).toBe(true)
    return result
  }
  return { session, offer, accept }
}

describe('C169 Fast Mason renovation options', () => {
  it.each([
    ['A143_Stonecutter', 'stone', 1],
    ['A143_Stonecutter', 'stone', 2],
    ['C122_Bricklayer', 'clay', 1],
    ['C122_Bricklayer', 'clay', 2],
    ['D121_ClayPlasterer', 'clay', 1],
  ] as const)('applies %s when offering and paying for %s after collecting %i', (card, material, amount) => {
    const { accept } = collect(material, amount, player => player.occupationPlayed.push(card))
    const owner = accept().state.players[0]!
    expect(owner.houseType).toBe(material)
    expect(owner.resources).toMatchObject({ [material]: amount - 1, reed: 0 })
  })

  it.each([
    ['A123_FrameBuilder', 'wood', 1],
    ['CWM011_Contractor', 'food', 0],
  ] as const)('permits the only affordable payment via %s', (card, substitute, clayLeft) => {
    const { accept } = collect('clay', 1, player => {
      player.occupationPlayed.push(card)
      player.resources[substitute] = 1
    }, 2)
    const owner = accept().state.players[0]!
    expect(owner.houseType).toBe('clay')
    expect(owner.resources).toMatchObject({ clay: clayLeft, [substitute]: 0, reed: 0 })
  })

  it.each([1, 2])('offers direct stone via Conservator after collecting %i stone with the matching costs', amount => {
    const { accept } = collect('stone', amount, player => {
      player.houseType = 'wood'
      player.occupationPlayed.push('A087_Conservator')
      if (amount === 1) player.occupationPlayed.push('A143_Stonecutter')
    })
    const owner = accept().state.players[0]!
    expect(owner.houseType).toBe('stone')
    expect(owner.resources).toMatchObject({ stone: 0, reed: 0 })
  })

  it.each([4, 5])('respects the Wood Slide Hammer threshold with %i wooden rooms', rooms => {
    const { offer, accept } = collect('stone', 4, player => {
      player.houseType = 'wood'
      player.rooms = rooms
      player.roomTiles = Array.from({ length: rooms }, (_, i) => ({ row: i % 3, col: Math.floor(i / 3) }))
      player.minorPlayed = ['C013_WoodSlideHammer']
    })
    if (rooms === 4) {
      expect(offer.interaction).toMatchObject({ stateId: 'wait', request: { kind: 'confirm-next-player' } })
      expect(offer.state.players[0]!.houseType).toBe('wood')
      return
    }
    const owner = accept().state.players[0]!
    expect(owner.houseType).toBe('stone')
    expect(owner.resources).toMatchObject({ stone: 1, reed: 0 })
  })

  it('keeps a renovation ban even with a direct target and all its resources', () => {
    const { offer } = collect('stone', 2, player => {
      player.houseType = 'wood'
      player.minorPlayed = ['A010_WoodenShed']
      player.occupationPlayed.push('A087_Conservator')
    })
    expect(offer.interaction).toMatchObject({ stateId: 'wait', request: { kind: 'confirm-next-player' } })
    expect(offer.state.players[0]!.houseType).toBe('wood')
    expect(offer.state.players[0]!.resources.stone).toBe(2)
  })

  it('leaves the payment choice to the player when wood and clay are both affordable', () => {
    const { session, accept } = collect('clay', 2, player => {
      player.occupationPlayed.push('A123_FrameBuilder')
      player.resources.wood = 1
    })
    const payment = accept()
    expect(payment.interaction).toMatchObject({ stateId: 'wait', promptKey: 'prompt.selectPayment' })
    expect(payment.state.players[0]!.resources).toMatchObject({ wood: 1, clay: 2 })
    const choices = sessionOptions(payment)
    expect(choices.some(option => (option.labelParams?.resourcesPaid as { clay?: number })?.clay === 2)).toBe(true)
    const wood = choices.find(option => (option.labelParams?.resourcesPaid as { wood?: number })?.wood === 1)
    expect(wood).toBeDefined()
    const result = session.resolveChoice(0, wood!.value)
    expect(result.ok, result.error).toBe(true)
    expect(result.state.players[0]!.houseType).toBe('clay')
    expect(result.state.players[0]!.resources).toMatchObject({ wood: 0, clay: 2, reed: 0 })
  })

  it('cannot skip a tier just because enough stone was collected', () => {
    const { offer } = collect('stone', 2, player => { player.houseType = 'wood' }, 2)
    expect(offer.interaction).toMatchObject({ stateId: 'wait', request: { kind: 'confirm-next-player' } })
    expect(offer.state.players[0]!.houseType).toBe('wood')
    expect(offer.state.players[0]!.resources.stone).toBe(2)
  })

  it('does not offer an unaffordable clay renovation when only direct stone is affordable', () => {
    const { offer } = collect('clay', 1, player => {
      player.occupationPlayed.push('A087_Conservator')
      Object.assign(player.resources, { stone: 2, reed: 1 })
    })
    expect(offer.interaction).toMatchObject({ stateId: 'wait', request: { kind: 'confirm-next-player' } })
    expect(offer.state.players[0]!.resources).toMatchObject({ clay: 1, stone: 2, reed: 1 })
  })

  it('keeps the collected stone and existing house when the player declines direct renovation', () => {
    const { session, offer } = collect('stone', 2, player => {
      player.houseType = 'wood'
      player.occupationPlayed.push('A087_Conservator')
    }, 6)
    expect(offer.interaction).toMatchObject({ stateId: 'wait', sourceCard: MASON })
    const result = session.resolveChoice(0, '__skip__')
    expect(result.ok, result.error).toBe(true)
    expect(result.state.players[0]!.houseType).toBe('wood')
    expect(result.state.players[0]!.resources).toMatchObject({ stone: 2, reed: 0 })
  })
})
