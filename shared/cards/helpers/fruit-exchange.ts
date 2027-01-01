import { createEventQuery } from '../../events/query'
import type { CardListenerContext } from '../card-listeners'

export const countFruitTurnedInto = (
  { ownActionEvents, actionEvents, player }: Pick<CardListenerContext, 'ownActionEvents' | 'actionEvents' | 'player'>,
  good: 'food' | 'cider',
): number => createEventQuery(ownActionEvents ?? actionEvents ?? [])
  .filter('resource.exchanged', ({ paidFrom, gained }) =>
    paidFrom.kind === 'player' && paidFrom.playerId === player.id && (gained[good] ?? 0) > 0)
  .reduce((total, { paid }) => total + (paid.fruit ?? 0), 0)
