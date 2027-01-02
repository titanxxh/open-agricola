import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import type { ActionFlow, GameState, PlayerState } from '../../contract/types'
import { registerAdHocAction } from '../../actions/helpers/ad-hoc-action-registry'
import { findActionSpaceById, spaceHasPlayer } from '../../domain/space'
import { readCardExtraData, writeCardExtraData } from '../helpers/card-state'
import { gainLeaf } from '../helpers/pay-gain-node'
import { type BoardSlot, getBoardIntersections, getRoundSpaceActionId } from '../helpers/round-action-topology'

const CARD_ID = 'F168_Musketeer'
const MARK = 'card_F168_Musketeer_mark'
const REWARDS = [undefined, undefined, 'sheep', 'boar', 'cattle'] as const

type MarkedSpace = { slot: BoardSlot; nameKey?: string }
const marked = (player: Readonly<PlayerState>) => readCardExtraData<MarkedSpace[]>(player, CARD_ID, 'spaces') ?? []

const describeSlot = (state: GameState, slot: BoardSlot): MarkedSpace => {
  const id = typeof slot === 'number' ? getRoundSpaceActionId(state, slot) : slot
  const nameKey = id ? findActionSpaceById(state, id)?.nameKey : undefined
  return { slot, ...(nameKey ? { nameKey } : {}) }
}
const markLeaf = (picked: string[]): ActionFlow => ({ type: 'leaf', actionId: MARK, sourceCard: CARD_ID, params: { picked } })
const readPicked = (params: Record<string, unknown> | undefined) => (params?.picked ?? []) as string[]
const candidates = (state: GameState, picked: string[]) =>
  getBoardIntersections(state).filter(slots => picked.every(value => slots.map(String).includes(value)))
const openSlots = (state: GameState, picked: string[]) => {
  const remaining = candidates(state, picked)
  return [...new Set(remaining.flat())].filter(slot => !remaining.every(slots => slots.includes(slot)))
}

registerAdHocAction({
  id: MARK,
  nameKey: `cards.${CARD_ID}.name`,
  descriptionKey: `cards.${CARD_ID}.name`,
  roundAvailable: 1,
  gainPerRound: {},
  canBeExecutedByPlayer: () => true,
  execute: ({ state, player, params }) => {
    const picked = readPicked(params)
    const remaining = candidates(state, picked)
    if (remaining.length === 1) {
      writeCardExtraData(player, CARD_ID, 'spaces', remaining[0]!.map(slot => describeSlot(state, slot)))
      return { type: 'ok' }
    }
    return {
      type: 'request', promptKey: 'ui.interactionFlowSelect',
      request: { kind: 'choice', options: openSlots(state, picked).map(slot => {
        const { nameKey } = describeSlot(state, slot)
        return { value: String(slot), ...(nameKey ? { labelKey: nameKey } : { labelKey: 'ui.roundLabel', labelParams: { round: slot } }) }
      }) },
    }
  },
  resolveChoice: ({ state, params }, choice) => {
    const picked = readPicked(params)
    const open = openSlots(state, picked).map(String)
    if (!open.length) return { type: 'flow', flow: markLeaf([]) }
    return open.includes(choice)
      ? { type: 'flow', flow: markLeaf([...picked, choice]) } : { type: 'fail', errorKey: 'log.actionFail' }
  },
})

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: () => markLeaf([]),
    onAllWorkersPlaced: (state, player) => {
      const occupied = marked(player).filter(({ slot }) => {
        const id = typeof slot === 'number' ? getRoundSpaceActionId(state, slot) : slot
        const space = id ? findActionSpaceById(state, id) : undefined
        return !!space && spaceHasPlayer(space, player.id)
      }).length
      const animal = REWARDS[occupied]
      if (animal) return gainLeaf(CARD_ID, { [animal]: 1 })
    },
    getStatePresentation: player => ({ publicCardMarkers: marked(player).map(({ slot, nameKey }) => ({
      id: String(slot), label: typeof slot === 'number' ? `R${slot}` : slot, sourceCardId: CARD_ID, ...(nameKey ? { labelKey: nameKey } : {}),
    })) }),
  },
} satisfies CardImpl

export const F168_Musketeer = defineOccupationCard({
  meta: {
    id: "F168_Musketeer",
    name: "Musketeer",
    deck: "F",
    number: 168,
    category: "LIVESTOCK_PROVIDER",
    desc: ["Mark the intersection between 4 action spaces. At the end of each Work Phase, if 2/3/4 of those spaces are occupied by your People, you get 1 <SHEEP>/<PIG>/<CATTLE>."],
    cost: {},
    players: "4+",
    implemented: true,
  },
  impl: cardImpl,
})
