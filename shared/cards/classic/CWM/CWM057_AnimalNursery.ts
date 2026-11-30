import { registerAdHocAction } from '../../../actions/helpers/ad-hoc-action-registry'
import { ALL_ANIMAL_KEYS, animalKeysForState, type AnimalKey } from '../../../contract/animals'
import type { ActionFlow, GameState, PlayerState } from '../../../contract/types'
import { defineMinorCard } from '../../card-source'
import { readCardExtraData, writeCardExtraData } from '../../helpers/card-state'
import { getAssignedAnimalsByType } from '../../../domain/animals'
import { syncBreedPlacements } from '../../../domain/harvest-breed-placement'
import type { CardImpl } from '../../registry'

const CARD_ID = 'CWM057_AnimalNursery'
const PLACE = `card_${CARD_ID}_place`

type AnimalCounts = Partial<Record<AnimalKey, number>>

/**
 * Newborns on the card by species. They leave the supply and the farm, so no rule
 * counts or uses them during the game; scoring adds them back (`heldAnimals`).
 */
const nurseryAnimals = (player: PlayerState): AnimalCounts =>
  readCardExtraData<AnimalCounts>(player, CARD_ID, 'nursery') ?? {}

const total = (counts: AnimalCounts) => Object.values(counts).reduce((sum, count) => sum + (count ?? 0), 0)

const placedAnimals = (params: Record<string, unknown> | undefined): AnimalCounts => {
  const animals = params?.animals
  if (!animals || typeof animals !== 'object') return {}
  return Object.fromEntries(Object.entries(animals).filter(([animal, count]) =>
    ALL_ANIMAL_KEYS.includes(animal as AnimalKey) && Number.isSafeInteger(count) && (count as number) > 0)) as AnimalCounts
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
  // Only unplaced newborns move: a payment would take housed animals and card markers first,
  // and would count as paying.
  execute: ({ state, player, params, eventSink }) => {
    const animals = placedAnimals(params)
    if (total(animals) <= 0) return { type: 'fail', errorKey: 'log.action' }
    const housed = getAssignedAnimalsByType(player, state)
    const next = { ...nurseryAnimals(player) }
    for (const [animal, count] of Object.entries(animals) as [AnimalKey, number][]) {
      if ((player.resources[animal] ?? 0) - (housed[animal] ?? 0) < count) return { type: 'fail', errorKey: 'log.action' }
      next[animal] = (next[animal] ?? 0) + count
    }
    for (const [animal, count] of Object.entries(animals) as [AnimalKey, number][]) player.resources[animal] -= count
    writeCardExtraData(player, CARD_ID, 'nursery', next)
    syncBreedPlacements(state, player)
    eventSink?.emit<'resource.moved'>({
      type: 'resource.moved',
      resources: animals,
      from: { kind: 'player', playerId: player.id },
      to: { kind: 'card', playerId: player.id, cardId: CARD_ID },
      reason: 'cardEffect',
      sourceCardId: CARD_ID,
    })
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

/** Every non-empty choice of newborns, by species. */
const newbornChoices = (state: GameState, player: PlayerState, animals: AnimalCounts): AnimalCounts[] => {
  let choices: AnimalCounts[] = [{}]
  for (const animal of animalKeysForState(state)) {
    const limit = Math.min(animals[animal] ?? 0, player.resources[animal] ?? 0)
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
    // "They cannot be used for any purpose … but are counted at the end of the game."
    getRuleContributions: (player) => ({ heldAnimals: nurseryAnimals(player) }),
    getStatePresentation: (player) => ({
      animalMarkers: Object.entries(nurseryAnimals(player)).flatMap(([animal, count]) =>
        (count ?? 0) > 0 ? [{ animal: animal as AnimalKey, count: count! }] : []),
    }),
  },
  listeners: [
    {
      // "Immediately after their birth": newborns that find no room run away in the reorganization
      // that settles the birth, and `breed` completion reactions run only after it, so the card
      // takes them at that reorganization's start.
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
    implemented: true,
  },
  impl: cardImpl,
})

export const CWM057_AnimalNursery_impl = CWM057_AnimalNursery.impl
