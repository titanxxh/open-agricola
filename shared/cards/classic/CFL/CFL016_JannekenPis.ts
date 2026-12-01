import { futureMeeplesNode } from '../../../actions/effects/internal/future-meeples'
import type { PlayerState } from '../../../contract/types'
import { findPlayerById } from '../../../domain/player'
import { definePlayerActionCard } from '../../card-source'
import { getPlayedCardDefinitions } from '../../helpers/card-type'
import { createPlayerActionSpaces, definePlayerActionSpaceFlow, registerPlayerActionSpace } from '../../player-action-space'

const CARD_ID = 'CFL016_JannekenPis'
const BACKYARD_WELL = 'CWM062_BackyardWell'
const playedWells = (player: PlayerState) => getPlayedCardDefinitions(player).filter(card => /\bWell$/i.test(card.name))
const spaceId = (hostCardId: string) => `${CARD_ID}:${hostCardId}`

registerPlayerActionSpace({
  cardId: CARD_ID,
  access: 'owner',
  createDefinitions: (state, ownerId) => {
    const owner = findPlayerById(state, ownerId)
    if (!owner) return []
    return playedWells(owner).map(({ id: hostCardId }) => ({
      hostCardId,
      ...definePlayerActionSpaceFlow({
        id: spaceId(hostCardId),
        nameKey: `cards.${hostCardId}.name`,
        descriptionKey: 'actions.future-meeples.description',
        canBeExecutedByPlayer: (_state, player) =>
          player.id === ownerId && playedWells(player).some(well => well.id === hostCardId),
        flowFactory: ({ state, player }) => hostCardId === BACKYARD_WELL
          ? {
              ...futureMeeplesNode({ cardId: hostCardId, playerId: player.id, startRound: state.round + 1, count: 3, resources: { food: 1 } }),
              sourceCard: CARD_ID,
            }
          : { type: 'leaf', actionId: 'activate-card-effect', sourceCard: CARD_ID, params: { cardId: hostCardId, hook: 'onBuy' } },
      }),
    }))
  },
})

export const CFL016_JannekenPis = definePlayerActionCard({
  meta: {
    id: CARD_ID, name: 'Jeanneke-Pis', deck: 'CFL', number: 16,
    playerActionCardType: 'minor', artUrl: 'assets/classic/CFL/CFL016.png',
    prerequisite: 'Have a Well', cost: { stone: 1 }, vp: 1,
    desc: ['Your __Well__ is an additional action space for you only. Whenever you use your __Well__, you activate its effect again. (Wells are cards whose name ends with "Well".)'],
  },
  impl: {
    reaches: [BACKYARD_WELL],
    prerequisiteCheck: player => playedWells(player).length > 0,
    effect: {
      id: CARD_ID,
      onBuy: (state, player) => {
        const missing = new Set(playedWells(player).map(well => spaceId(well.id)))
        for (const space of state.actionSpaces) missing.delete(space.id)
        state.actionSpaces.push(...createPlayerActionSpaces(state).filter(space => missing.has(space.id)))
      },
    },
    listeners: [{
      id: `${CARD_ID}-new-well`, cardIds: [CARD_ID], actions: ['improvement', 'occupation'], phases: ['after'], mandatory: true,
      handler: ({ state, player, eventQuery }) => {
        const played = eventQuery.filter('card.played')
        const newWell = playedWells(player).some(well => played.some(event => event.cardId === well.id)
          && !state.actionSpaces.some(space => space.id === spaceId(well.id)))
        if (newWell) return {
          countCardUse: false,
          flow: { type: 'leaf', actionId: 'activate-card-effect', sourceCard: CARD_ID, params: { cardId: CARD_ID, hook: 'onBuy' } },
        }
      },
    }],
  },
})
