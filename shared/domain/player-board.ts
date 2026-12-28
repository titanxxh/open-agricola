import type { GameState, PlayerState } from '../contract/types.ts'
import type { AnimalKey } from '../contract/animals.ts'
import { Farmyard } from './farmyard.ts'
import { FarmInteraction } from './farmyard-interaction.ts'
import { AnimalZones, canAccommodateAllAnimals } from './animal-zones.ts'

type AnimalType = AnimalKey

export class PlayerBoard {
  readonly farmyard: Farmyard
  readonly farmInteraction: FarmInteraction
  readonly animals: AnimalZones
  private readonly player: PlayerState
  private readonly state: GameState

  constructor(player: PlayerState, state: GameState) {
    this.player = player
    this.state = state
    this.animals = new AnimalZones(player, state)
    this.farmyard = new Farmyard(
      player,
      state,
      () => this.animals.nonPastureAnimalCounts(),
      (farm) => canAccommodateAllAnimals(state, { ...player, ...farm }, []),
    )
    this.farmInteraction = new FarmInteraction(player)
  }

  protected getState(): GameState {
    return this.state
  }

  hasRoomFor(animal: AnimalType): boolean {
    const remaining = this.animals.capacityRemaining()
    return remaining[animal] > 0
  }

  totalAnimalCapacity(): number {
    return this.animals.totalCapacity()
  }

  familySize(): number {
    return (this.player.workers ?? []).filter((w) => w.isActive).length
  }
}

export function playerBoard(state: GameState, idx: number): PlayerBoard {
  const player = state.players[idx]
  if (!player) throw new Error(`playerBoard: no player at index ${idx}`)
  return new PlayerBoard(player, state)
}
