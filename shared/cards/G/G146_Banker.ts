import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import type { ActionFlow, ActionSpace, GameState, PlayerState, Resource } from '../../contract/types'
import { registerAdHocAction } from '../../actions/helpers/ad-hoc-action-registry'
import { readCardExtraData, writeCardExtraData } from '../helpers/card-state'
import { gainLeaf } from '../helpers/pay-gain-node'
import { getAdjacentBoardActionSpaceIds } from '../helpers/round-action-topology'

const CARD_ID = 'G146_Banker'
const MARK = 'card_G146_Banker_mark'
const marked = (player: PlayerState) => readCardExtraData<string>(player, CARD_ID, 'space')

const targets = (state: GameState, player: PlayerState): ActionSpace[] => {
  const current = marked(player)
  const boardSpaces = state.actionSpaces.filter(space => !space.hostCardId && getAdjacentBoardActionSpaceIds(state, space.id).length)
  if (!current) return boardSpaces
  const neighbors = getAdjacentBoardActionSpaceIds(state, current)
  return boardSpaces.filter(space => neighbors.includes(space.id))
}
const markLeaf: ActionFlow = { type: 'leaf', actionId: MARK, sourceCard: CARD_ID }

registerAdHocAction({
  id: MARK,
  nameKey: `cards.${CARD_ID}.name`,
  descriptionKey: `cards.${CARD_ID}.name`,
  roundAvailable: 1,
  gainPerRound: {},
  canBeExecutedByPlayer: (state, player) => targets(state, player).length > 0,
  execute: ({ state, player }) => ({
    type: 'request', promptKey: 'ui.interactionFlowSelect',
    request: { kind: 'choice', options: targets(state, player).map(({ id, nameKey }) => ({ value: id, labelKey: nameKey })) },
  }),
  resolveChoice: ({ state, player }, choice) => {
    const target = targets(state, player).find(({ id }) => id === choice)
    if (!target) return { type: 'fail', errorKey: 'log.actionFail' }
    writeCardExtraData(player, CARD_ID, 'space', target.id)
    writeCardExtraData(player, CARD_ID, 'nameKey', target.nameKey)
    return { type: 'ok' }
  },
})

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: () => markLeaf,
    onRoundStart: (_state, player) => marked(player) ? markLeaf : undefined,
    getStatePresentation: player => {
      const space = marked(player)
      const labelKey = readCardExtraData<string>(player, CARD_ID, 'nameKey')
      return { publicCardMarkers: space ? [{ id: space, label: space, sourceCardId: CARD_ID, ...(labelKey ? { labelKey } : {}) }] : [] }
    },
  },
  listeners: [{
    id: CARD_ID, cardIds: [CARD_ID], actionSpaces: 'all', phases: ['after'], scope: 'any', mandatory: true,
    handler: ({ player, ownerPlayer, space }) => {
      if (space.id !== marked(ownerPlayer ?? player)) return
      const goods = (Object.keys(space.gainPerRound ?? {}) as (keyof Resource)[]).filter(key => (space.gainPerRound?.[key] ?? 0) > 0)
      const children = goods.map(good => ({ ...gainLeaf(CARD_ID, { [good]: 1 }), targetPlayerId: player.id }))
      if (children.length) return { sourceCard: CARD_ID, flow: children.length === 1 ? children[0]! : { type: 'xor', targetPlayerId: player.id, children } }
    },
  }],
} satisfies CardImpl

export const G146_Banker = defineOccupationCard({
  meta: {
    id: "G146_Banker",
    name: "Banker",
    deck: "G",
    number: 146,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Immediately mark an action space with an Arrow token. At the start of each Round, move the token to an adjacent space. A marked accumulation space provides 1 additional Good of its type."],
    cost: {},
    players: "3+",
    implemented: true,
  },
  impl: cardImpl,
})
