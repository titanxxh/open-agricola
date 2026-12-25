import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import type { RuleBody } from '../../contract/rule-plans'
import type { ActionFlow, ActionSpace, GameState, PlayerState } from '../../contract/types'
import { registerAdHocAction } from '../../actions/helpers/ad-hoc-action-registry'
import { getWorkersHeldOnCard, holdWorkersOnCard } from '../helpers/card-held-workers'
import { isCardFlagged } from '../helpers/card-state'
import { getCardEffect } from '../card-effects'
import { getPlayerActionSpaceConfig } from '../player-action-space'
import { releaseSupplyWorker } from '../../domain/supply-workers'
import { isImprovementPledged } from '../../domain/pledged-improvement'

const CARD_ID = 'H036_MadonnaStatue'
const REMOVE = 'card_H036_MadonnaStatue_remove'

const removable = (player: PlayerState) =>
  [...player.improvements, ...player.minorPlayed].filter(id => id !== CARD_ID && !isImprovementPledged(player, id))
const removeLeaf = (left: number): ActionFlow => ({ type: 'leaf', actionId: REMOVE, sourceCard: CARD_ID, params: { left } })

const keepAway = (player: PlayerState, workerIds: string[]) => {
  if (workerIds.length) holdWorkersOnCard(player, CARD_ID, [...getWorkersHeldOnCard(player, CARD_ID), ...workerIds])
}
const GOODS_OPERATIONS = ['card-fact-refund', 'take-stored-resources', 'harvest-selected-supply-reward', 'gain-per-building-resource-collected']
const givesGoods = (body: RuleBody): boolean =>
  body.kind === 'gain' || (body.kind === 'operation' && GOODS_OPERATIONS.includes(body.operation.kind))
const lastingState = (player: PlayerState, cardId: string): ActionFlow[] => {
  if (!getCardEffect(cardId)?.timedRules?.some(rule => rule.retainAfterCardLeaves && !givesGoods(rule.body))) return []
  const restore = (params: Record<string, unknown>): ActionFlow => ({ type: 'leaf', actionId: 'special-effect', sourceCard: cardId, params })
  return [
    ...Object.entries(player.cardStates[cardId]?.extraData ?? {}).map(([key, value]) => restore({ kind: 'set-extra-data', key, value })),
    ...(isCardFlagged(player, cardId) ? [restore({ kind: 'set-flag', flag: true })] : []),
  ]
}
const removeSpaces = (state: GameState, cardId: string) => {
  const leaving = (space: ActionSpace) => space.hostCardId === cardId || getPlayerActionSpaceConfig(space.id)?.cardId === cardId
  const occupants = state.actionSpaces.filter(leaving).flatMap(space => space.takenBy)
  for (const player of state.players) {
    keepAway(player, player.workers.map(({ id }) => id)
      .filter(id => occupants.some(entry => entry.playerId === player.id && entry.workerId === id)))
  }
  state.actionSpaces = state.actionSpaces.filter(space => !leaving(space))
}

registerAdHocAction({
  id: REMOVE,
  nameKey: `cards.${CARD_ID}.name`,
  descriptionKey: `cards.${CARD_ID}.name`,
  roundAvailable: 1,
  gainPerRound: {},
  canBeExecutedByPlayer: (_state, player) => removable(player).length > 0,
  execute: ({ player }) => ({
    type: 'request', promptKey: 'ui.interactionFlowSelect',
    request: { kind: 'choice', options: removable(player).map(id => ({
      value: id, labelKey: player.improvements.includes(id) ? `improvements.${id}.name` : `cards.${id}.name`, targetCard: { cardId: id, actionNameKeys: [] },
    })) },
  }),
  resolveChoice: ({ state, player, params }, choice) => {
    if (!removable(player).includes(choice)) return { type: 'fail', errorKey: 'log.actionFail' }
    const left = Number(params?.left) - 1
    removeSpaces(state, choice)
    keepAway(player, getWorkersHeldOnCard(player, choice))
    const lasting = lastingState(player, choice)
    if (!lasting.length) for (const worker of player.workers) {
      if (worker.supplyUse?.sourceCard === choice && worker.supplyUse.status === 'reserved') releaseSupplyWorker(state, player, worker)
    }
    return { type: 'flow', flow: { type: 'seq', children: [
      { type: 'leaf', actionId: 'special-effect', sourceCard: CARD_ID, params: { kind: 'return-card-to-board', cardId: choice } },
      ...lasting,
      { type: 'leaf', actionId: 'special-effect', sourceCard: choice, params: { kind: 'remove-future-meeples' } },
      left > 0 ? removeLeaf(left) : { type: 'leaf', actionId: 'reorganize', sourceCard: CARD_ID, actionContext: { onlyIfUnplaced: true } },
    ] } }
  },
})

const cardImpl = {
  prerequisiteCheck: player => removable(player).length >= 2,
  effect: { id: CARD_ID, onBuy: () => removeLeaf(2) },
} satisfies CardImpl

export const H036_MadonnaStatue = defineMinorCard({
  meta: {
    id: "H036_MadonnaStatue",
    name: "Madonna Statue",
    deck: "H",
    number: 36,
    category: "POINTS_PROVIDER",
    desc: ["Immediately remove 2 Improvements that are face up in front of you (return Major Improvements to the Major Improvement board). You no longer get any Goods promised to you by these cards."],
    cost: {},
    vp: 2,
    prerequisite: "2 Improvements",
    improvementPrerequisites: { min: 2 },
    implemented: true,
  },
  impl: cardImpl,
})
