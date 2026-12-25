import { defineOccupationCard } from '../card-source'
import { readCardExtraData } from '../helpers/card-state'
import { canBuildFreeStable } from '../helpers/free-stable'
import { gainLeaf } from '../helpers/pay-gain-node'
import { positionKey } from '../../domain/farm'
import { getActionStableConstructions } from '../helpers/construction-events'
import type { PlayerState } from '../../contract/types'

const CARD_ID = 'F108_BeeKeeper'

const key = (player: PlayerState) => readCardExtraData<string>(player, CARD_ID, 'hive')
const exists = (player: PlayerState) => player.stableTiles.some(t => positionKey(t) === key(player))

export const F108_BeeKeeper = defineOccupationCard({
  meta: {
    id: "F108_BeeKeeper",
    name: "Bee Keeper",
    deck: "F",
    number: 108,
    category: "FOOD_PROVIDER",
    desc: ["When you play this card, immediately build 1 <STABLE> at no cost, placed on its side. That <STABLE> cannot hold Animals, but gives you 1 <FOOD> at the start of each Harvest."],
    cost: {},
    players: "1+",
    implemented: true,
  },
  impl: {
    prerequisiteCheck: canBuildFreeStable,
    listeners: [
      {
        id: CARD_ID,
        cardIds: [CARD_ID],
        actions: ['stables'],
        phases: ['immediatelyAfter'],
        mandatory: true,
        handler: context => {
          const { player, sourceCard } = context
          const built = getActionStableConstructions(context, player.id).filter(stable => stable.kind === 'normal')
          if (!built.length || (sourceCard !== CARD_ID && !built.some(t => positionKey(t) === key(player)))) return
          return {
            flow: {
              type: 'leaf',
              actionId: 'special-effect',
              sourceCard: CARD_ID,
              params: {
                kind: 'set-extra-data',
                key: 'hive',
                value: sourceCard === CARD_ID ? positionKey(built[0]!) : '',
              },
            },
          }
        },
      },
    ],
    effect: {
      id: CARD_ID,
      onBuy: () => ({
        type: 'leaf',
        actionId: 'stables',
        sourceCard: CARD_ID,
        actionContext: { max: 1, exactCost: {} },
      }),
      onStartHarvest: (_s, player) => (exists(player) ? gainLeaf(CARD_ID, { food: 1 }) : undefined),
      onComputeAnimalZones: (player, zones) => {
        for (const z of zones) if (z.id === 'stable:' + key(player)) z.blocked = true
      },
      computePastureCapacityModifiers: player => [
        {
          sourceCard: CARD_ID,
          kind: 'replacement',
          appliesTo: c => exists(player) && c.pasture.tiles.some(t => positionKey(t) === key(player)),
          apply: n => n / 2,
        },
      ],
    },
  },
})
