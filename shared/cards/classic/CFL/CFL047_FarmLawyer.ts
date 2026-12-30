import { faceDownOccupationId } from '../../helpers/cards-in-play'
import { defineOccupationCard } from '../../card-source'
import type { CardImpl } from '../../registry'
import type { ActionChoiceOption, GameState, PlayerState } from '../../../contract/types'
import { registerAdHocAction } from '../../../actions/helpers/ad-hoc-action-registry'
import { refreshChoiceOptions } from '../../../actions/helpers/refresh-choice-options'
import { gainLeaf } from '../../helpers/pay-gain-node'
import { readCardExtraData, writeCardExtraData } from '../../helpers/card-state'
import { cardEffectHandChangedEvent } from '../../../session/private-hand-events'

const CARD_ID = 'CFL047_FarmLawyer'

const TRANSFER = 'card_CFL047_FarmLawyer_transfer'

const NO_TARGET: ActionChoiceOption = { value: 'continue', labelKey: 'ui.interactionContinue' }

const targetPlayers = (state: GameState, player: PlayerState) =>
  !state.ordinaryCardDecks.occupation.length ? []
    : state.players.filter((other) => other.id !== player.id && other.resources.food > player.resources.food)

const transferOptions = (state: GameState, player: PlayerState): ActionChoiceOption[] =>
  targetPlayers(state, player).map((other) => ({
    value: other.id,
    labelKey: 'ui.interactionSelection',
    descriptionPreview: {
      kind: 'action',
      labelKey: 'actions.gain.name',
      actor: {
        playerId: other.id,
        name: other.name,
        nameIsDefault: other.nameIsDefault ?? false,
        index: state.players.indexOf(other),
      },
      effectPreview: {
        kind: 'resourceExchange',
        resourcesGained: { food: other.resources.food - player.resources.food },
      },
    },
  }))

registerAdHocAction({
  id: TRANSFER,
  nameKey: `cards.${CARD_ID}.name`,
  descriptionKey: `cards.${CARD_ID}.name`,
  roundAvailable: 1,
  gainPerRound: {},
  canBeExecutedByPlayer: () => true,
  projectInteractionRequest: ({ state, player, afterAnytime }, request) => {
    if (!afterAnytime || request.kind !== 'choice') return { request }
    const issued = request.options.filter(({ value }) => value !== NO_TARGET.value)
    const targets = transferOptions(state, player)
    return { request: { ...request, options: refreshChoiceOptions(issued, targets.length ? targets : [NO_TARGET]) } }
  },
  execute: ({ state, player }) => {
    const options = transferOptions(state, player)
    if (!options.length) return { type: 'ok' }
    return {
      type: 'request',
      promptKey: 'ui.interactionFlowSelect',
      request: { kind: 'choice', options },
    }
  },
  resolveChoice: ({ state, player, emitPrivateEvent }, choice) => {
    const targets = targetPlayers(state, player)
    if (choice === NO_TARGET.value && !targets.length) return { type: 'ok' }
    const other = targets.find(({ id }) => id === choice)
    if (!other) return { type: 'fail', errorKey: 'log.actionFail', recoverable: true }
    if (!player.occupationPlayed.includes(CARD_ID)) return { type: 'fail', errorKey: 'log.actionFail' }
    const food = other.resources.food - player.resources.food
    player.occupationPlayed = player.occupationPlayed.filter((id) => id !== CARD_ID)
    other.occupationHand.push(CARD_ID)
    emitPrivateEvent?.(
      cardEffectHandChangedEvent(
        other.id,
        [...other.occupationHand],
        'occupation',
        CARD_ID,
        TRANSFER,
      ),
    )
    const hidden = [
      ...(readCardExtraData<string[]>(player, CARD_ID, 'faceDownOccupations') ?? []),
      state.ordinaryCardDecks.occupation.shift()!,
    ]
    writeCardExtraData(player, CARD_ID, 'faceDownOccupations', hidden)
    player.extraOccupationsFromCards.push(faceDownOccupationId(CARD_ID, hidden.length))
    writeCardExtraData(
      player,
      CARD_ID,
      'publicCardMarkers',
      hidden.map((_id, index) => ({
        id: faceDownOccupationId(CARD_ID, index + 1),
        label: 'Occupation',
        labelKey: 'ui.occupationCards',
        sourceCardId: CARD_ID,
      })),
    )
    return { type: 'flow', flow: gainLeaf(CARD_ID, { food }) }
  },
})

const cardImpl = {
  effect: { id: CARD_ID, onBuy: () => ({ type: 'leaf', actionId: TRANSFER, sourceCard: CARD_ID }) },
} satisfies CardImpl

export const CFL047_FarmLawyer = defineOccupationCard({
  meta: {
    id: 'CFL047_FarmLawyer',
    name: 'Farm Lawyer',
    deck: 'CFL',
    number: 47,
    players: '1+',
    desc: [
      'Immediately choose an opponent who has more <FOOD> than you and gain the difference from the general supply. Pass this occupation to their hand. Draw an occupation face down in front of you; it counts as played but has no effect.',
    ],
    implemented: true,
    artUrl: 'assets/classic/CFL/CFL047.png',
  },
  presentation: { publicCardMarkers: true },
  impl: cardImpl,
})
