import { registerAdHocAction } from '../../../actions/helpers/ad-hoc-action-registry'
import { animalKeysForState, type AnimalKey } from '../../../contract/animals'
import type { ActionFlow, GameState, PlayerState } from '../../../contract/types'
import { defineMinorCard } from '../../card-source'
import { readCardExtraData, writeCardExtraData } from '../../helpers/card-state'
import type { CardImpl } from '../../registry'

const CARD_ID = 'CWM057_AnimalNursery'
const PLACE = `card_${CARD_ID}_place`

type AnimalCounts = Partial<Record<AnimalKey, number>>

/** Animals on the card by species: they must stay there, so they are also its zone's floor. */
const nurseryAnimals = (player: PlayerState): AnimalCounts =>
  readCardExtraData<AnimalCounts>(player, CARD_ID, 'nursery') ?? {}

const total = (counts: AnimalCounts) => Object.values(counts).reduce((sum, count) => sum + (count ?? 0), 0)

const placedAnimals = (params: Record<string, unknown> | undefined): AnimalCounts => {
  const animals = params?.animals
  if (!animals || typeof animals !== 'object') return {}
  return Object.fromEntries(Object.entries(animals).filter(([, count]) =>
    Number.isSafeInteger(count) && (count as number) > 0)) as AnimalCounts
}

registerAdHocAction({
  id: PLACE,
  nameKey: 'actions.store-on-card.name',
  descriptionKey: 'actions.store-on-card.description',
  roundAvailable: 1,
  gainPerRound: {},
  canBeExecutedByPlayer: () => true,
  previewEffect: ({ params }) => ({
    kind: 'resourceMovement',
    resources: placedAnimals(params),
    from: { kind: 'player' },
    to: { kind: 'card', cardId: CARD_ID },
  }),
  execute: ({ player, params }) => {
    const animals = placedAnimals(params)
    const next = { ...nurseryAnimals(player) }
    for (const [animal, count] of Object.entries(animals) as [AnimalKey, number][]) {
      next[animal] = (next[animal] ?? 0) + count
      if (next[animal]! > (player.resources[animal] ?? 0)) return { type: 'fail', errorKey: 'log.action' }
    }
    if (total(animals) <= 0) return { type: 'fail', errorKey: 'log.action' }
    writeCardExtraData(player, CARD_ID, 'nursery', next)
    return { type: 'ok' }
  },
})

/** The owner's latest birth while its newborns still wait for their placement. */
const unsettledBirth = (state: GameState, player: PlayerState) => {
  if (!state.harvestBreedPlacement?.[player.id] && !state.nonHarvestBreedPlacement?.[player.id]) return
  for (let index = state.events.length - 1; index >= 0; index -= 1) {
    const event = state.events[index]!
    if (event.type === 'farm.animalBred' && (event.targetPlayerId ?? event.actorPlayerId) === player.id) return event
  }
}

/** Every non-empty choice of newborns, by species, that the card can take now. */
const newbornChoices = (state: GameState, player: PlayerState, animals: AnimalCounts): AnimalCounts[] => {
  const held = nurseryAnimals(player)
  let choices: AnimalCounts[] = [{}]
  for (const animal of animalKeysForState(state)) {
    const limit = Math.min(animals[animal] ?? 0, (player.resources[animal] ?? 0) - (held[animal] ?? 0))
    choices = choices.flatMap((choice) => Array.from({ length: Math.max(0, limit) + 1 }, (_, count) =>
      count > 0 ? { ...choice, [animal]: count } : choice))
  }
  return choices.filter((choice) => total(choice) > 0)
}

const placeLeaf = (animals: AnimalCounts): ActionFlow => ({
  type: 'leaf',
  actionId: PLACE,
  sourceCard: CARD_ID,
  params: { animals },
})

const cardImpl = {
  effect: {
    id: CARD_ID,
    onComputeAnimalZones: (player, zones) => {
      const animals = nurseryAnimals(player)
      const capacity = total(animals)
      if (capacity <= 0) return
      zones.push({
        id: `card:${CARD_ID}`,
        zoneType: 'card',
        cardId: CARD_ID,
        capacity,
        animalType: null,
        animalCount: 0,
        allowedAnimalType: null,
        minimumAnimalCounts: { ...animals },
      })
    },
    // The card holds exactly the newborns placed on it.
    getInvalidAnimals: (player, _zone, meeples) => {
      const room = { ...nurseryAnimals(player) }
      return meeples.filter((meeple) => {
        if ((room[meeple.type] ?? 0) <= 0) return true
        room[meeple.type]! -= 1
        return false
      })
    },
    // "They cannot be used for any purpose": no cooking, paying or releasing them.
    computeResourceCommitments: (_state, owner) => {
      const animals = nurseryAnimals(owner)
      return total(animals) > 0 ? [{ playerId: owner.id, resources: animals }] : []
    },
    // Nor do they breed (owner ruling, #1998).
    computeBreedableAnimalCount: (_state, player, animal, count) => {
      const held = nurseryAnimals(player)[animal] ?? 0
      return held > 0 ? Math.max(0, count - held) : undefined
    },
  },
  listeners: [
    {
      // "Immediately after their birth": newborns that find no room run away in the reorganization
      // that settles the birth, and `breed` completion reactions run only after it, so the card
      // offers its space at that reorganization's start.
      id: `${CARD_ID}-newborns`,
      cardIds: [CARD_ID],
      actions: ['reorganize'],
      phases: ['before'],
      handler: ({ state, player }) => {
        const birth = unsettledBirth(state, player)
        if (!birth || readCardExtraData(player, CARD_ID, 'offeredBirth') === birth.id) return
        const choices = newbornChoices(state, player, birth.animals)
        if (choices.length === 0) return
        const offer: ActionFlow = choices.length === 1
          ? { ...placeLeaf(choices[0]!), optional: true }
          : { type: 'xor', optional: true, children: choices.map(placeLeaf) }
        return {
          sourceCard: CARD_ID,
          flow: {
            type: 'seq',
            children: [
              {
                type: 'leaf',
                actionId: 'special-effect',
                sourceCard: CARD_ID,
                params: { kind: 'set-extra-data', key: 'offeredBirth', value: birth.id },
              },
              offer,
            ],
          },
        }
      },
    },
  ],
} satisfies CardImpl

export const CWM057_AnimalNursery = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: 'Animal Nursery',
    deck: 'CWM',
    number: 57,
    cost: { wood: 2 },
    vp: 1,
    desc: [
      'You may place newborn animals of any type on this card immediately after their birth. They cannot be used for any purpose or moved off this card, but are counted at the end of the game. (This card does not count as a pasture or <STABLE>.)',
    ],
    artUrl: '/assets/classic/CWM/CWM057.png',
    animalHolder: true,
    implemented: true,
  },
  impl: cardImpl,
})

export const CWM057_AnimalNursery_impl = CWM057_AnimalNursery.impl
