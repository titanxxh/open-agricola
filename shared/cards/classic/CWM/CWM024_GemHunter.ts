import type { ActionFlow, PlayerState } from '../../../contract/types'
import { findActionSpaceById } from '../../../domain/space'
import { defineOccupationCard } from '../../card-source'
import type { CardImpl } from '../../registry'
import { gainLeaf, returnToSpaceThenGainFlow } from '../../helpers/pay-gain-node'
import { ownerSpecialEffect } from '../../helpers/action-space-tokens'
import { readCardExtraData } from '../../helpers/card-state'
import { collectTakeAmount } from '../../helpers/partial-take'
import { getAccumulationCollection } from '../../helpers/event-provenance'

const CARD_ID = 'CWM024_GemHunter'

// A before reaction can start another collect of the same pile before the outer collect finishes.
const entryKey = (spaceId: string) => 'clayAtCollectEntry:' + spaceId
const entriesFor = (player: PlayerState, spaceId: string) =>
  readCardExtraData<number[]>(player, CARD_ID, entryKey(spaceId)) ?? []
const setEntries = (player: PlayerState, spaceId: string, entries: number[]) =>
  ownerSpecialEffect(CARD_ID, player.id, { kind: 'set-extra-data', key: entryKey(spaceId), value: entries.length ? entries : null })

const cardImpl = {
  listeners: [
    {
      id: CARD_ID + '-record-clay',
      cardIds: [CARD_ID],
      actions: ['collect'],
      phases: ['before'],
      mandatory: true,
      handler: (context) => {
        if (context.state.round > 9) return
        const hint = context.actionContext?.spaceId
        const source = typeof hint === 'string' ? findActionSpaceById(context.state, hint) : context.space
        if (!source || !Object.values(source.gainPerRound).some(amount => amount > 0)) return
        const entries = entriesFor(context.player, source.id)
        if (!entries.length && collectTakeAmount(context, 'clay') <= 0) return
        return { countCardUse: false, flow: setEntries(context.player, source.id, [...entries, source.resources.clay ?? 0]) }
      },
    },
    {
      id: CARD_ID + '-clay',
      cardIds: [CARD_ID],
      actions: ['collect'],
      phases: ['after'],
      handler: (context) => {
        const collection = getAccumulationCollection(context)
        if (!collection) return
        const { player } = context
        const entries = entriesFor(player, collection.space.id)
        const clay = collection.resources.clay ?? 0
        const initialClay = entries.at(-1) ?? clay + collection.space.resources.clay
        const clear = entries.length ? setEntries(player, collection.space.id, entries.slice(0, -1)) : undefined
        if (!clay) return clear ? { countCardUse: false, flow: clear } : undefined
        let reward: ActionFlow = gainLeaf(CARD_ID, { stone: 1 })
        if (context.state.round <= 9 && initialClay >= 3 && clay >= initialClay) {
          reward = returnToSpaceThenGainFlow({
            cardId: CARD_ID, targetSpaceId: collection.space.id, cost: { clay: 1 }, gain: { stone: 1 },
          }).flow
        }
        return { sourceCard: CARD_ID, flow: clear ? { type: 'seq', children: [clear, reward] } : reward }
      },
    },
  ],
} satisfies CardImpl

export const CWM024_GemHunter = defineOccupationCard({
  meta: {
    id: 'CWM024_GemHunter',
    name: "Gem Hunter",
    deck: 'CWM',
    number: 24,
    desc: ["Whenever you receive <CLAY> from an accumulation space, you also get 1 <STONE>. In round 9 or earlier, if that space has at least 3 <CLAY>, you must leave 1 <CLAY> there to get that <STONE>."],
    cost: {},
    vp: 0,
    prerequisite: "",
    players: '1+',
    passing: false,
    extraVp: false,
    implemented: true,
    artUrl: '/assets/classic/CWM/CWM024.png',
  },
  impl: cardImpl,
})

export const CWM024_GemHunter_impl = CWM024_GemHunter.impl
