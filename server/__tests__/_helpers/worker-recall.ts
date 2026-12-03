import { expect } from 'vitest'
import type { SessionResponse } from '../../game/authoritative-session'

type Recall = { cardId: string; playerId: string; workerId: string; fromSpaceId: string }

export function expectCardRecalls(response: SessionResponse, expected: Recall[]) {
  const { events, log, players } = response.state
  expect(events.filter(event => event.type === 'worker.returned' && event.trigger?.recallFromSpaceId))
    .toMatchObject(expected.map(({ cardId, playerId, workerId, fromSpaceId }) => ({
      sourceCardId: cardId, to: 'home', workers: [{ playerId, workerId }], trigger: { recallFromSpaceId: fromSpaceId },
    })))
  expect(log.filter(entry => entry.key === 'log.workerReturned' && entry.params?.fromSpace).toReversed())
    .toMatchObject(expected.map(({ playerId, fromSpaceId }) => ({
      playerId,
      params: { player: players.find(player => player.id === playerId)!.name, fromSpace: `actions.${fromSpaceId}.name`, destination: 'home' },
    })))
}
