import { afterEach, expect, it } from 'vitest'
import type { GameState, InteractionAnimalReorgZone, PlayerState } from '../../shared/contract/types'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import { serializeSessionSnapshot } from '../../shared/session/serialization'
import { playMinor } from './_helpers/batch07-card-play'
import { playOccupation } from './_helpers/card-play-lifecycle'
import { assertRejectedUnchanged } from './_helpers/session-assertions'
import { startHarvestRoundEnd } from './_helpers/session-fixtures'
import { cardSession, disposeCardSessions, offersCard, ok, stock } from './_helpers/single-card-session'

const CARD = 'H011_ShepherdsPipe'
type Counts = Partial<Record<'sheep' | 'boar' | 'cattle', number>>

afterEach(disposeCardSessions)

const PASTURE = 'pasture-1'
const STABLE = 'stable:0-4'
const HOUSE = 'house:2-0'

const smallFarm = (player: PlayerState) => {
  player.pastures = [{ id: PASTURE, tiles: [{ row: 2, col: 4 }], animalType: null, animalCount: 0 }]
  player.fenceSegments = ['H-2-4', 'H-3-4', 'V-2-4', 'V-2-5']
    .map(edge => ({ edge, type: 'fence' as const, source: { kind: 'own' as const, ownerPlayerId: player.id } }))
  player.stableTiles = [{ row: 0, col: 4 }]
}
const farm = (configure: (player: PlayerState, state: GameState) => void = () => {}) =>
  cardSession({ round: 9, reveal: ['sheep-market', 'pig-market'] }, (player, state) => {
    state.players.forEach(smallFarm)
    player.minorPlayed = [CARD]
    configure(player, state)
  })

const reorgZones = (response: SessionResponse): InteractionAnimalReorgZone[] => {
  if (response.interaction.stateId !== 'wait' || response.interaction.request.kind !== 'animal-reorg') {
    throw new Error(`Expected animal reorganization, got ${JSON.stringify(response.interaction)}`)
  }
  return response.interaction.request.zones
}
const assign = (response: SessionResponse, byZone: Record<string, Counts>) =>
  reorgZones(response).map(({ animalCounts: _counts, ...zone }) => {
    const held = Object.entries(byZone[zone.id] ?? {})
    return {
      ...zone,
      animalType: held.length === 1 ? held[0]![0] : null,
      animalCount: held.reduce((sum, [, count]) => sum + count, 0),
      ...(held.length > 1 ? { animalCounts: byZone[zone.id] } : {}),
    }
  })
const reject = (session: GameSession, seat: number, byZone: Record<string, Counts>) =>
  assertRejectedUnchanged(session, () => session.resolveChoice(seat, 'confirm', { zones: assign(session.getState(), byZone) }))

it('keeps 2 more sheep in a pasture and 2 sheep in an unfenced stable', () => {
  const session = farm((_player, state) => stock(state, 'sheep-market', { sheep: 7 }))
  const pending = ok(session.takeAction(0, 'sheep-market'))

  expect(reorgZones(pending).find(zone => zone.id === PASTURE))
    .toMatchObject({ capacity: 2, reservedCapacity: { sheep: 2 }, animalType: 'sheep', animalCount: 4 })
  expect(reorgZones(pending).find(zone => zone.id === STABLE)).toMatchObject({ capacity: 1, reservedCapacity: { sheep: 1 } })
  reject(session, 0, { [PASTURE]: { sheep: 5 }, [STABLE]: { sheep: 2 } })
  reject(session, 0, { [PASTURE]: { sheep: 4 }, [STABLE]: { sheep: 3 } })

  const housed = ok(session.resolveChoice(0, 'confirm', {
    zones: assign(pending, { [PASTURE]: { sheep: 4 }, [STABLE]: { sheep: 2 }, [HOUSE]: { sheep: 1 } }),
  }))
  const player = housed.state.players[0]!
  expect(player.resources.sheep).toBe(7)
  expect(player.pastures[0]).toMatchObject({ animalType: 'sheep', animalCount: 4 })
  expect(player.stableAnimals).toEqual({ '0-4': { animalType: 'sheep', animalCount: 2 } })
  expect(housed.pastureCapacities?.[player.id]).toEqual({ [PASTURE]: 4 })
  const saved = session.withCtx(() => serializeSessionSnapshot(session.state, session)).frame.players[0]!
  expect(saved.pastureCapacities).toEqual({ [PASTURE]: 4 })
  expect(saved.stableAnimalZones).toEqual([
    expect.objectContaining({ id: STABLE, capacity: 1, reservedCapacity: { sheep: 1 }, animalCount: 2 }),
  ])
})

it('gives no extra place to other animals or to a player without the card', () => {
  const session = farm((_player, state) => {
    stock(state, 'pig-market', { boar: 4 })
    stock(state, 'sheep-market', { sheep: 4 })
  })
  const boar = ok(session.takeAction(0, 'pig-market'))
  reject(session, 0, { [PASTURE]: { boar: 3 } })
  reject(session, 0, { [STABLE]: { boar: 2 } })
  const housed = ok(session.resolveChoice(0, 'confirm', {
    zones: assign(boar, { [PASTURE]: { boar: 2 }, [STABLE]: { boar: 1 }, [HOUSE]: { boar: 1 } }),
  }))
  expect(housed.pastureCapacities?.[housed.state.players[0]!.id]).toEqual({ [PASTURE]: 2 })
  ok(session.resolveChoice(0, 'confirm'))

  ok(session.takeAction(1, 'sheep-market'))
  reject(session, 1, { [PASTURE]: { sheep: 3 } })
  reject(session, 1, { [STABLE]: { sheep: 2 } })
})

it('adds only sheep, and only beside a sheep that takes an ordinary place, in a pasture with several animals', () => {
  const session = farm((player, state) => {
    player.minorPlayed = ['CWM084_FriendlyPastures', CARD]
    player.stableTiles = [{ row: 2, col: 4 }]
    player.pastures[0] = { ...player.pastures[0]!, animalType: 'boar', animalCount: 4 }
    player.resources.boar = 4
    stock(state, 'sheep-market', { sheep: 3 })
  })
  const pending = ok(session.takeAction(0, 'sheep-market'))
  expect(reorgZones(pending).find(zone => zone.id === PASTURE)).toMatchObject({ capacity: 4, allowedAnimalType: null })
  reject(session, 0, { [PASTURE]: { sheep: 2, boar: 4 } })
  reject(session, 0, { [PASTURE]: { sheep: 1, boar: 4 } })

  const housed = ok(session.resolveChoice(0, 'confirm', {
    zones: assign(pending, { [PASTURE]: { sheep: 3, boar: 3 }, [HOUSE]: { boar: 1 } }),
  }))
  expect(housed.state.players[0]!.pastures[0]).toMatchObject({ animalCount: 6, animalCounts: { sheep: 3, boar: 3 } })
})

it('adds to Animal Bedding in each unfenced stable but not to the stable Stable Master uses', () => {
  const second = 'stable:0-3'
  const start = (cards: { minors?: string[], occupations?: string[] }) => {
    const session = farm((player, state) => {
      player.stableTiles.push({ row: 0, col: 3 })
      player.minorPlayed = [CARD, ...cards.minors ?? []]
      player.occupationPlayed = cards.occupations ?? []
      stock(state, 'sheep-market', { sheep: 9 })
    })
    return { session, pending: ok(session.takeAction(0, 'sheep-market')) }
  }
  const master = start({ occupations: ['C089_StableMaster'] })
  reject(master.session, 0, { [STABLE]: { sheep: 4 }, [second]: { sheep: 2 } })
  reject(master.session, 0, { [STABLE]: { sheep: 3 }, [second]: { sheep: 3 } })
  ok(master.session.resolveChoice(0, 'confirm', { zones: assign(master.pending, { [STABLE]: { sheep: 3 }, [second]: { sheep: 2 } }) }))

  const bedding = start({ minors: ['E012_AnimalBedding'] })
  reject(bedding.session, 0, { [STABLE]: { sheep: 4 } })
  ok(bedding.session.resolveChoice(0, 'confirm', { zones: assign(bedding.pending, { [STABLE]: { sheep: 3 }, [second]: { sheep: 3 } }) }))
})

it('adds nothing to a stable that cannot hold animals', () => {
  const session = farm((player, state) => {
    player.occupationPlayed = ['F108_BeeKeeper']
    player.cardStates.F108_BeeKeeper = { extraData: { hive: '0-4' } }
    stock(state, 'sheep-market', { sheep: 1 })
  })
  const pending = ok(session.takeAction(0, 'sheep-market'))
  reject(session, 0, { [STABLE]: { sheep: 1 } })
  ok(session.resolveChoice(0, 'confirm', { zones: assign(pending, { [PASTURE]: { sheep: 1 } }) }))
})

it('houses a newborn sheep in the pasture that already holds its usual 2', () => {
  const birth = (cards: string[]) => {
    const session = cardSession({ round: 9 }, (player, state) => {
      state.players.forEach(smallFarm)
      player.minorPlayed = cards
      player.pastures[0] = { ...player.pastures[0]!, animalType: 'sheep', animalCount: 2 }
      player.stableAnimals = { '0-4': { animalType: 'boar', animalCount: 1 } }
      player.houseAnimals = { '2-0': 'cattle' }
      Object.assign(player.resources, { sheep: 2, boar: 1, cattle: 1 })
      state.players.forEach(entry => { entry.resources.food = 10 })
    })
    let pending = ok(startHarvestRoundEnd(session))
    for (let step = 0; step < 12 && pending.interaction.stateId === 'wait' && pending.interaction.request.kind !== 'animal-reorg'; step += 1) {
      const { playerIndex, request } = pending.interaction
      pending = ok(session.resolveChoice(playerIndex, 'confirm', request.kind === 'feed' ? { selections: [] } : undefined))
    }
    return { session, pending }
  }
  const others = { [STABLE]: { boar: 1 }, [HOUSE]: { cattle: 1 } }

  const { session, pending } = birth([CARD])
  expect(reorgZones(pending).find(zone => zone.id === PASTURE)).toMatchObject({ animalType: 'sheep', animalCount: 3 })
  const housed = ok(session.resolveChoice(0, 'confirm', { zones: assign(pending, { [PASTURE]: { sheep: 3 }, ...others }) }))
  expect(housed.state.players[0]!.pastures[0]).toMatchObject({ animalType: 'sheep', animalCount: 3 })
  expect(housed.state.players[0]!.resources.sheep).toBe(3)

  const without = birth([])
  expect(reorgZones(without.pending).find(zone => zone.id === PASTURE)).toMatchObject({ animalType: 'sheep', animalCount: 2 })
  reject(without.session, 0, { [PASTURE]: { sheep: 3 }, ...others })
})

it('counts the 2 extra places of a sheep pasture as capacity for cards that read it', () => {
  const bonus = (cardId: string, held: Counts) => {
    const session = farm((player, state) => {
      player.occupationPlayed = [cardId]
      const [[animalType, animalCount]] = Object.entries(held) as [['sheep' | 'boar', number]]
      player.pastures[0] = { ...player.pastures[0]!, animalType, animalCount }
      player.resources[animalType] = animalCount
      state.players[1]!.pastures[0]!.tiles.push({ row: 2, col: 3 })
    })
    return session.getState().scores[0]!.categories.find(entry => entry.key === 'cardBonusVp')?.total ?? 0
  }
  expect(bonus('A134_FullFarmer', { sheep: 4 })).toBe(1)
  expect(bonus('A134_FullFarmer', { sheep: 2 })).toBe(0)
  expect(bonus('A134_FullFarmer', { boar: 2 })).toBe(1)
  expect(bonus('B098_OrganicFarmer', { sheep: 1 })).toBe(1)
  expect(bonus('B098_OrganicFarmer', { boar: 1 })).toBe(0)
  expect(bonus('C136_RanchProvost', { sheep: 1 })).toBe(3)
  expect(bonus('C136_RanchProvost', { boar: 1 })).toBe(0)
})

it('raises the number of sheep that Barn Master needs in a full pasture', () => {
  const offers = (held: Counts) => {
    const session = cardSession({ round: 4 }, player => {
      smallFarm(player)
      player.stableTiles = []
      player.minorPlayed = [CARD]
      player.occupationHand = ['G089_BarnMaster']
      const [[animalType, animalCount]] = Object.entries(held) as [['sheep' | 'boar', number]]
      player.pastures[0] = { ...player.pastures[0]!, animalType, animalCount }
      player.resources[animalType] = animalCount
    })
    return offersCard(playOccupation(session, 'G089_BarnMaster'), 'G089_BarnMaster')
  }
  expect(offers({ sheep: 2 })).toBe(false)
  expect(offers({ sheep: 4 })).toBe(true)
  expect(offers({ boar: 2 })).toBe(true)
})

it('counts the extra places when a card asks whether every new animal fits', () => {
  const doable = (cards: string[]) => {
    const session = cardSession({ round: 5 }, player => {
      smallFarm(player)
      player.minorPlayed = cards
      player.occupationHand = ['B167_StableSergeant']
      player.pastures[0] = { ...player.pastures[0]!, animalType: 'sheep', animalCount: 2 }
      player.resources.sheep = 2
      player.resources.food = 5
    })
    return offersCard(playOccupation(session, 'B167_StableSergeant'), 'B167_StableSergeant')
  }
  expect(doable([CARD])).toBe(true)
  expect(doable([])).toBe(false)
})

it('is played only with a sheep', () => {
  const play = (sheep: number) => {
    const session = cardSession({ round: 5 }, player => {
      smallFarm(player)
      player.minorHand = [CARD]
      if (sheep > 0) player.pastures[0] = { ...player.pastures[0]!, animalType: 'sheep', animalCount: sheep }
      player.resources.sheep = sheep
    })
    return playMinor(session, CARD).state.players[0]!.minorPlayed
  }
  expect(play(1)).toEqual([CARD])
  expect(play(0)).toEqual([])
})
