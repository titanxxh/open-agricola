import type { Page, WebSocket } from '@playwright/test'
import { restoreSnapshotHistory } from '../../client/services/snapshot-history'
import type { HistoryReferenceEnvelope, StateUpdateEnvelope } from '../../shared/contract/protocol/game'
import type { ServerEvent } from '../../shared/contract/protocol/ws'

export type WireServerEvent = ServerEvent | HistoryReferenceEnvelope

function createDecoder(restore: typeof restoreSnapshotHistory) {
  let previous: StateUpdateEnvelope | undefined
  return (data: string): ServerEvent => {
    const message = JSON.parse(data) as WireServerEvent
    if (message?.type !== 'stateUpdate') return message
    const snapshot = message.sync === 'history-reference' ? restore(message, previous) : message
    if (!snapshot) throw new Error(`Missing history base for ${message.roomId} version ${message.version}`)
    previous = snapshot
    return snapshot
  }
}

export function observeServerEvents(socket: WebSocket, receive: (message: ServerEvent) => void) {
  const decode = createDecoder(restoreSnapshotHistory)
  socket.on('framereceived', ({ payload }) => {
    if (typeof payload !== 'string') return
    let message: ServerEvent
    try { message = decode(payload) } catch (error) {
      if (error instanceof SyntaxError) return
      throw error
    }
    receive(message)
  })
}

declare global {
  interface Window { createServerEventDecoder: () => ReturnType<typeof createDecoder> }
}

export function installServerEventDecoder(page: Page) {
  return page.addInitScript({
    content: `window.createServerEventDecoder = () => (${createDecoder})(${restoreSnapshotHistory});`,
  })
}
