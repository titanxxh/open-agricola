import { countRoomAnimals } from '../../domain/animals'
import { getPastureAnimalCounts } from '../../domain/pasture'
import { defineOccupationCard } from '../card-source'
import type { CardListenerRegistration, CardListenerContext } from '../card-listeners'
import type { ActionHookPhase, ActionHookResult } from '../../actions/hooks'
import type { ActionFlow, PlayerState } from '../../contract/types'
import { gainLeaf } from '../helpers/pay-gain-node'
import { sumResourcePaid } from '../helpers/event-provenance'
import { writeCardInfobox, initCardState } from '../helpers/card-state'
import type { CardImpl } from '../registry'

const CARD_ID = 'C148_MudWallower'

const isAccumulationSpace = (context: CardListenerContext): boolean => {
  if (!context.space) return false
  const gainPerRound = context.space.gainPerRound ?? {}
  return Object.values(gainPerRound).some((v) => (v ?? 0) > 0)
}

const specialEffect = (params: Record<string, unknown>): ActionFlow => ({
  type: 'leaf',
  actionId: 'special-effect',
  sourceCard: CARD_ID,
  params,
})

const beforeAccumulationSpaceListener: CardListenerRegistration = {
  id: 'C148-mud-wallower-before-accumulation-space',
  cardIds: [CARD_ID],
  phases: ['before'],
  actionSpaces: 'all',
  handler: (context: CardListenerContext): ActionHookResult | void => {
    if (!isAccumulationSpace(context)) return

    const current = context.player.cardStates?.[CARD_ID]?.counters ?? {}
    const counter = current.counter ?? 0
    const held = current.held ?? 0
    const nextCounter = counter + 1

    if (nextCounter >= 4) {
      const resetCounter = nextCounter - 4
      return {
        flow: {
          type: 'seq',
          children: [
            specialEffect({ kind: 'set-counter', key: 'counter', value: resetCounter }),
            specialEffect({ kind: 'set-counter', key: 'held', value: held + 1 }),
            specialEffect({ kind: 'set-infobox', text: `${resetCounter % 4} / 4` }),
            gainLeaf(CARD_ID, { boar: 1 }),
          ],
        },
        sourceCard: CARD_ID,
      }
    }
    return {
      flow: {
        type: 'seq',
        children: [
          specialEffect({ kind: 'set-counter', key: 'counter', value: nextCounter }),
          specialEffect({ kind: 'set-infobox', text: `${nextCounter % 4} / 4` }),
        ],
      },
      sourceCard: CARD_ID,
    }
  },
}

const computePigsInC148 = (player: PlayerState): number => {
  const pastureBoars = player.pastures
    .reduce((sum, p) => sum + getPastureAnimalCounts(p).boar, 0)
  const houseBoars = countRoomAnimals(player, 'boar')
  const stableBoars = Object.values(player.stableAnimals ?? {})
    .reduce((sum, assignment) => sum + (assignment.animalType === 'boar' ? assignment.animalCount : 0), 0)
  return Math.max(
    0,
    (player.resources.boar ?? 0) - pastureBoars - houseBoars - stableBoars,
  )
}

const syncHeldDownwardFlow = (player: PlayerState): ActionFlow | undefined => {
  const counters = player.cardStates?.[CARD_ID]?.counters
  if (!counters) return undefined
  const held = counters.held ?? 0
  if (held <= 0) return undefined

  const pigsInC148 = computePigsInC148(player)
  if (pigsInC148 >= held) return undefined
  return specialEffect({ kind: 'set-counter', key: 'held', value: pigsInC148 })
}

const afterExchangeSyncListener: CardListenerRegistration = {
  id: 'C148-mud-wallower-after-exchange',
  cardIds: [CARD_ID],
  phases: ['after' as ActionHookPhase],
  actions: ['exchange'],
  handler: (context: CardListenerContext): ActionHookResult | void => {
    const flow = syncHeldDownwardFlow(context.player)
    return flow ? { flow, sourceCard: CARD_ID } : undefined
  },
}

const afterReorgSyncListener: CardListenerRegistration = {
  id: 'C148-mud-wallower-after-reorg',
  cardIds: [CARD_ID],
  phases: ['after' as ActionHookPhase],
  actions: ['reorganize'],
  handler: (context: CardListenerContext): ActionHookResult | void => {
    const flow = syncHeldDownwardFlow(context.player)
    return flow ? { flow, sourceCard: CARD_ID } : undefined
  },
}

const afterPaySyncListener: CardListenerRegistration = {
  id: 'C148-mud-wallower-after-pay-sync',
  cardIds: [CARD_ID],
  phases: ['after' as ActionHookPhase],
  actions: ['pay'],
  handler: (context: CardListenerContext): ActionHookResult | void => {
    const result = context.result
    if (!result || result.type !== 'ok') return
    const boarPaid = sumResourcePaid(context.actionEvents ?? context.transactionEvents, 'boar')
    if (boarPaid <= 0) return
    const flow = syncHeldDownwardFlow(context.player)
    return flow ? { flow, sourceCard: CARD_ID } : undefined
  },
}

const cardImpl = {
  listeners: [beforeAccumulationSpaceListener, afterExchangeSyncListener, afterPaySyncListener, afterReorgSyncListener],
  effect: {
  id: CARD_ID,
  onBuy: (_state, player) => {
    const counters = initCardState(player, CARD_ID)
    counters.counter = 0
    counters.held = 0
    writeCardInfobox(player, CARD_ID, '0 / 4')
  },
  onComputeAnimalZones: (player, zones, _state) => {
    const held = player.cardStates?.[CARD_ID]?.counters?.held ?? 0
    if (held <= 0) return
    const pigsInC148 = computePigsInC148(player)
    zones.push({
      id: `card:${CARD_ID}`,
      zoneType: 'card',
      cardId: CARD_ID,
      capacity: held,
      animalType: 'boar',
      animalCount: pigsInC148,
      allowedAnimalType: 'boar',
      capacityCounterKey: 'held',
      capacityLossOnPayment: true,
    })
  },
  getInvalidAnimals: () => [],
},
  reaches: [] as readonly string[],
} satisfies CardImpl

export const C148_MudWallower = defineOccupationCard({
  presentation: { counters: ['counter', 'held'] },
  meta: {
    id: CARD_ID,
    name: 'Mud Wallower',
    deck: 'C',
    number: 148,
    category: 'FARM_PLANNER',
    desc: ['Every fourth time you use an accumulation space, you get 1 <PIG>, held by this card.'],
    cost: {},
    animalHolder: true,
    players: '4+',
    evenMoreSet: true,
  },
  impl: cardImpl,
})

export const C148_MudWallower_impl = C148_MudWallower.impl
