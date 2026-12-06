import type { FarmField, PlayerFarmState } from '../farmyard'

export type BlankResources = Partial<PlayerFarmState['resources']>

export type BlankPlayerOverrides = {
  id?: string
  name?: string
  resources?: BlankResources
  rooms?: number
  houseType?: PlayerFarmState['houseType']
  fields?: FarmField[]
  roomTiles?: PlayerFarmState['roomTiles']
  stableTiles?: PlayerFarmState['stableTiles']
  fenceSegments?: PlayerFarmState['fenceSegments']
  pastures?: PlayerFarmState['pastures']
  improvements?: string[]
  minorPlayed?: string[]
  occupationPlayed?: string[]
}

const DEFAULT_RESOURCES: PlayerFarmState['resources'] = {
  wood: 0,
  clay: 0,
  reed: 0,
  stone: 0,
  food: 0,
  grain: 0,
  vegetable: 0,
  sheep: 0,
  boar: 0,
  cattle: 0,
  begging: 0,
}

export const makeBlankPlayer = (overrides: BlankPlayerOverrides = {}) => {
  const base = {
    id: overrides.id ?? 'p1',
    name: overrides.name ?? 'Tester',
    resources: { ...DEFAULT_RESOURCES, ...(overrides.resources ?? {}) },
    rooms: overrides.rooms ?? 2,
    houseType: overrides.houseType ?? ('wood' as const),
    fields: overrides.fields ?? [],
    roomTiles: overrides.roomTiles ?? [
      { row: 1, col: 0 },
      { row: 2, col: 0 },
    ],
    stableTiles: overrides.stableTiles ?? [],
    fenceSegments: overrides.fenceSegments ?? [],
    pastures: overrides.pastures ?? [],
    improvements: overrides.improvements ?? [],
    minorPlayed: overrides.minorPlayed ?? [],
    occupationPlayed: overrides.occupationPlayed ?? [],
    occupationHand: [] as string[],
    minorHand: [] as string[],
    cardStates: {} as Record<string, unknown>,
    actionStateUsed: {} as Record<string, unknown>,
    flags: {} as Record<string, unknown>,
    counts: {} as Record<string, number>,
  }
  return base
}
