import { installServerEventDecoder, type WireServerEvent } from './helpers/server-events'
import { authCookieNames } from '../server/auth-cookies'
import { expect, type APIRequestContext, type APIResponse, type Page } from '@playwright/test'
import type { GameSyncPayload } from '../shared/contract/protocol/game'
import type { ClientCommand, ServerEvent } from '../shared/contract/protocol/ws'
import { browserRequestHeaders, BACKEND_URL, FRONTEND_URL } from './fixtures'

declare global {
  interface Window {
    lifecycleSocket: WebSocket
    lifecycleMessages: ServerEvent[]
    lifecycleUpdate?: Extract<ServerEvent, { type: 'stateUpdate' }>
  }
}

const cookie = (response: APIResponse, name: string) => {
  const header = response.headersArray().find(header =>
    header.name.toLowerCase() === 'set-cookie' && header.value.startsWith(`${name}=`),
  )
  if (!header) throw new Error(`Missing ${name} cookie`)
  return header.value.split(';')[0]!.slice(name.length + 1)
}

export async function authenticateRoomClient(page: Page, request: APIRequestContext, username: string, displayName = username) {
  const oauth = await request.post(`${BACKEND_URL}/api/test/oauth/github/callback`, { headers: browserRequestHeaders(), data: {
    providerUserId: username, providerLogin: username, email: `${username}@example.com`, displayName,
  } })
  expect(oauth.ok()).toBe(true)
  const account = await request.post(`${BACKEND_URL}/api/auth/onboarding/complete`, {
    headers: { ...browserRequestHeaders(), Cookie: `${authCookieNames().onboarding}=${cookie(oauth, authCookieNames().onboarding)}` },
    data: { username, displayName, password: 'lifecycle-room-pass', confirmPassword: 'lifecycle-room-pass' },
  })
  expect(account.ok()).toBe(true)
  await page.context().addCookies([{ name: authCookieNames().session, value: cookie(account, authCookieNames().session), url: FRONTEND_URL }])
}

export async function joinRoomClients(pages: readonly Page[], request: APIRequestContext, locale: 'en' | 'zh' = 'en', roomId: 'dev2' | 'dev4' = 'dev2') {
  const suffix = crypto.randomUUID().slice(0, 8)
  for (const [index, page] of pages.entries()) {
    const username = `lifecycle_${suffix}_${index}`
    await authenticateRoomClient(page, request, username)
    await installServerEventDecoder(page)
    await page.addInitScript(locale => {
      localStorage.setItem('open-agricola-locale-v2', locale)
      window.lifecycleMessages = []
      const NativeWebSocket = window.WebSocket
      window.WebSocket = class extends NativeWebSocket {
        constructor(url: string | URL, protocols?: string | string[]) {
          super(url, protocols)
          window.lifecycleSocket = this
          const decode = window.createServerEventDecoder()
          this.addEventListener('message', event => {
            const message = decode(event.data)
            window.lifecycleMessages.push(message)
            if (message.type === 'stateUpdate') window.lifecycleUpdate = message
          })
        }
      }
    }, locale)
    await page.goto(`${FRONTEND_URL}/?player=p${index + 1}&transport=ws&room=${roomId}&devMode=1`)
    await expect(page.locator('.game-layout, .draft-overlay').first()).toBeVisible({ timeout: 30000 })
    await expect.poll(() => page.evaluate(() => window.lifecycleUpdate?.payload.state.players.length)).toBe(roomId === 'dev4' ? 4 : 2)
  }
}

export const roomSnapshot = (page: Page): Promise<GameSyncPayload> => page.evaluate(() => {
  if (!window.lifecycleUpdate) throw new Error('Room has not synchronized')
  return window.lifecycleUpdate.payload
})

export function roomDriver(pages: readonly Page[]) {
  const waitForVersion = async (version: number) => {
    for (const page of pages) await expect.poll(() => page.evaluate(() =>
      window.lifecycleUpdate?.version ?? -1,
    )).toBeGreaterThanOrEqual(version)
  }
  const command = async (playerIndex: number, body: ClientCommand) => {
    const actor = pages[playerIndex]!
    const requestId = crypto.randomUUID()
    await actor.evaluate(async ({ body, requestId }) => {
      const scopeRequest = `${requestId}-scope`
      const scope = await new Promise<Extract<ServerEvent, { type: 'commandScope' }>>((resolve, reject) => {
        const receive = (event: MessageEvent) => {
          const message: WireServerEvent = JSON.parse(event.data)
          if (!('requestId' in message) || message.requestId !== scopeRequest) return
          clearTimeout(timer)
          window.lifecycleSocket.removeEventListener('message', receive)
          if (message.type === 'commandScope') resolve(message)
          else reject(new Error(JSON.stringify(message)))
        }
        const timer = setTimeout(() => {
          window.lifecycleSocket.removeEventListener('message', receive)
          reject(new Error('Room command scope timed out'))
        }, 5000)
        window.lifecycleSocket.addEventListener('message', receive)
        window.lifecycleSocket.send(JSON.stringify({ type: 'getCommandScope', requestId: scopeRequest }))
      })
      const update = window.lifecycleUpdate
      if (!update) throw new Error('Room has not synchronized')
      window.lifecycleSocket.send(JSON.stringify({ ...body, requestId, commandContext: {
        scopeId: scope.scope.scopeId, commandId: crypto.randomUUID(), roomId: update.roomId,
        expectedVersion: update.version, inputWindowId: update.inputWindow?.id,
      } }))
    }, { body, requestId })
    const receipt = () => actor.evaluate(id => window.lifecycleMessages.find(message =>
      'requestId' in message && message.requestId === id &&
      (message.type === 'commandReceipt' || message.type === 'error'),
    ), requestId)
    await expect.poll(receipt).toBeTruthy()
    const result = await receipt()
    if (result?.type !== 'commandReceipt' || result.status !== 'completed') throw new Error(JSON.stringify(result))
    expect(result.receipt.outcome.ok, result.receipt.outcome.error).toBe(true)
    await waitForVersion(result.receipt.outcome.roomVersion!)
  }
  const ui = async (playerIndex: number, action: () => Promise<unknown>) => {
    const actor = pages[playerIndex]!
    const before = await actor.evaluate(() => window.lifecycleMessages.length)
    await action()
    const receipt = () => actor.evaluate(start => window.lifecycleMessages.slice(start).find(message =>
      message.type === 'commandReceipt' && message.status === 'completed',
    ), before)
    await expect.poll(receipt).toBeTruthy()
    const result = await receipt()
    if (result?.type !== 'commandReceipt' || result.status !== 'completed') throw new Error(JSON.stringify(result))
    expect(result.receipt.outcome.ok, result.receipt.outcome.error).toBe(true)
    await waitForVersion(result.receipt.outcome.roomVersion!)
  }
  const reload = async () => {
    for (const page of pages) {
      await page.reload()
      await expect(page.locator('.game-layout, .draft-overlay').first()).toBeVisible({ timeout: 30000 })
      await expect.poll(() => page.evaluate(() => !!window.lifecycleUpdate)).toBe(true)
    }
  }
  const newGame = async (seed = 428029) => {
    const previousRoomId = await pages[0].evaluate(() => window.lifecycleUpdate?.roomId)
    if (!previousRoomId) throw new Error('Room has not synchronized')
    await command(0, { type: 'newGame', seed })
    for (const page of pages) {
      await expect.poll(() => page.evaluate(() => window.lifecycleUpdate?.roomId)).not.toBe(previousRoomId)
      await expect.poll(() => page.evaluate(() => window.lifecycleUpdate?.payload.state.gameOver)).toBe(false)
    }
  }
  return { command, ui, reload, newGame }
}

export const publicRoomState = ({ state, scores }: GameSyncPayload) => ({
  round: state.round,
  roundPhase: state.roundPhase,
  players: state.players.map(player => ({
    id: player.id, resources: player.resources, stableTiles: player.stableTiles,
    fields: player.fields, pastures: player.pastures, houseAnimals: player.houseAnimals,
    farmyardSpaceStates: player.farmyardSpaceStates, improvements: player.improvements,
  })),
  events: state.events,
  log: state.log,
  scores,
})
