// @covers client/components/board/
// @covers client/app/animal-reorg-draft-presentation.ts
import { authCookieNames } from '../server/auth-cookies'
import { expect, test, type Page, type APIResponse } from '@playwright/test'
import type { GameSyncPayload } from '../shared/contract/protocol/game'
import type { ServerEvent } from '../shared/contract/protocol/ws'
import { browserRequestHeaders, BACKEND_URL, FRONTEND_URL } from './fixtures'
import { createWorkSession } from '../server/__tests__/_helpers/session-fixtures'
import { serializeState } from '../shared/session/serialization'

declare global {
  interface Window {
    mixedPasturePayload?: GameSyncPayload
    mixedPastureSocket: WebSocket
    mixedPastureScope: Extract<ServerEvent, { type: 'commandScope' }>['scope']
    mixedPastureContext: { roomId: string; expectedVersion: number; inputWindowId?: string }
  }
}

async function observe(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem('open-agricola-locale-v2', 'en')
    const NativeWebSocket = window.WebSocket
    window.WebSocket = class extends NativeWebSocket {
      constructor(url: string | URL, protocols?: string | string[]) {
        super(url, protocols)
        window.mixedPastureSocket = this
        this.addEventListener('message', event => {
          const message: ServerEvent = JSON.parse(event.data)
          if (message.type === 'commandScope') window.mixedPastureScope = message.scope
          if (message.type === 'stateUpdate') {
            window.mixedPasturePayload = message.payload
            window.mixedPastureContext = { roomId: message.roomId, expectedVersion: message.version, inputWindowId: message.inputWindow?.id }
          }
        })
      }
    }
  })
}

const cookie = (response: APIResponse, name: string) => response.headersArray()
  .find(header => header.name.toLowerCase() === 'set-cookie' && header.value.startsWith(`${name}=`))!
  .value.split(';')[0]!.slice(name.length + 1)

async function command(page: Page, body: Record<string, unknown>) {
  return page.evaluate(async input => {
    const commandId = crypto.randomUUID()
    return new Promise<Extract<ServerEvent, { type: 'commandReceipt'; status: 'completed' }>>((resolve, reject) => {
      const receive = (event: MessageEvent) => {
        const message: ServerEvent = JSON.parse(event.data)
        if (message.type !== 'commandReceipt' || message.requestId !== commandId || message.status !== 'completed') return
        clearTimeout(timer)
        window.mixedPastureSocket.removeEventListener('message', receive)
        resolve(message)
      }
      const timer = setTimeout(() => { window.mixedPastureSocket.removeEventListener('message', receive); reject(new Error('Command receipt timed out')) }, 10000)
      window.mixedPastureSocket.addEventListener('message', receive)
      window.mixedPastureSocket.send(JSON.stringify({ ...input, requestId: commandId, commandContext: {
        ...window.mixedPastureContext, scopeId: window.mixedPastureScope.scopeId, commandId,
      } }))
    })
  }, body)
}

async function joinClients(clients: Page[], request: import('@playwright/test').APIRequestContext) {
  for (const [index, client] of clients.entries()) {
    const username = `mixed_pasture_${Date.now().toString(36)}_${index}`
    const oauth = await request.post(`${BACKEND_URL}/api/test/oauth/github/callback`, { headers: browserRequestHeaders(), data: {
      providerUserId: username, providerLogin: username, email: `${username}@example.com`, displayName: username,
    } })
    expect(oauth.ok()).toBe(true)
    const complete = await request.post(`${BACKEND_URL}/api/auth/onboarding/complete`, {
      headers: { ...browserRequestHeaders(), Cookie: `${authCookieNames().onboarding}=${cookie(oauth, authCookieNames().onboarding)}` },
      data: { username, displayName: username, password: 'mixed-pasture-pass', confirmPassword: 'mixed-pasture-pass' },
    })
    expect(complete.ok()).toBe(true)
    await client.context().addCookies([{ name: authCookieNames().session, value: cookie(complete, authCookieNames().session), url: FRONTEND_URL }])
    await observe(client)
    await client.goto(`${FRONTEND_URL}/?player=p${index + 1}&transport=ws&room=dev2&devMode=1`)
    await expect(client.locator('.game-layout')).toBeVisible({ timeout: 30000 })
  }
}

const cellEdges = (row: number, col: number) => [`H-${row}-${col}`, `H-${row + 1}-${col}`, `V-${row}-${col}`, `V-${row}-${col + 1}`]

/**
 * Pasture 0-4 has a stable (capacity 4) and holds 2 boar; pasture 2-4 has none (capacity 2).
 * Without the card, pasture 0-4 holds a stored mix of 2 sheep and 2 boar it may no longer keep.
 */
function fixture(card = true) {
  return createWorkSession({ seed: 4242, configure(state) {
    state.round = 5
    for (const player of state.players) Object.assign(player.resources, { food: 40, sheep: 0, boar: 0, cattle: 0 })
    const owner = state.players[0]!
    owner.minorPlayed = card ? ['CWM084_FriendlyPastures'] : []
    owner.roomTiles = [{ row: 1, col: 0 }, { row: 2, col: 0 }]
    owner.stableTiles = [{ row: 0, col: 4 }]
    owner.stableAnimals = {}
    owner.houseAnimals = { '2-0': 'cattle' }
    owner.fenceSegments = [...cellEdges(0, 4), ...cellEdges(2, 4)]
      .map(edge => ({ edge, type: 'fence' as const, source: { kind: 'own' as const, ownerPlayerId: owner.id } }))
    owner.pastures = [
      { id: 'pasture-1', tiles: [{ row: 0, col: 4 }], animalType: 'boar', animalCount: 2 },
      { id: 'pasture-2', tiles: [{ row: 2, col: 4 }], animalType: null, animalCount: 0 },
    ]
    Object.assign(owner.resources, { boar: 2, cattle: 2 })
    state.actionSpaces.find(space => space.id === 'sheep-market')!.resources.sheep = 2
    if (!card) {
      owner.houseAnimals = {}
      owner.pastures[0] = { id: 'pasture-1', tiles: [{ row: 0, col: 4 }], animalType: null, animalCount: 4, animalCounts: { sheep: 2, boar: 2 } }
      Object.assign(owner.resources, { sheep: 2, boar: 2, cattle: 0 })
    }
  } })
}

test('a pasture with a stable takes a second species in the reorganization panel and keeps it after confirmation and reload', async ({ page, browser, request }, testInfo) => {
  const observer = await browser.newPage()
  try {
    await joinClients([page, observer], request)
    const session = fixture()
    try {
      const loaded = await command(page, { type: 'loadGame', state: session.withCtx(() => serializeState(session.state, {})) })
      expect(loaded.receipt.outcome.ok).toBe(true)
    } finally { session.dispose() }

    await page.locator('[data-action-id="sheep-market"] button').first().click()
    const panel = page.locator('.interaction-reorg-panel')
    await expect(panel).toBeVisible()
    const stabled = page.locator('[data-farm-tile-key="0-4"][data-farm-tile-player="p1"]')
    const plain = page.locator('[data-farm-tile-key="2-4"][data-farm-tile-player="p1"]')
    const row = (tile: typeof stabled, name: RegExp) => tile.locator('.pasture-control-row').filter({ hasText: name })

    // Start from a known draft: no sheep and no loose cattle in either pasture.
    for (const tile of [stabled, plain]) {
      for (const name of [/Sheep/i, /Cattle/i]) {
        const minus = row(tile, name).getByRole('button', { name: '-', exact: true })
        while (await minus.isEnabled()) await minus.click()
      }
    }
    for (let i = 0; i < 2; i++) await row(stabled, /Sheep/i).getByRole('button', { name: '+', exact: true }).click()
    await expect(stabled.locator('div.pasture-count .res-icon-sheep')).toBeVisible()
    await expect(stabled.locator('div.pasture-count .res-icon-boar')).toBeVisible()
    await expect(stabled.locator('div.pasture-count')).toHaveText(/2\s*2\s*\/4/)
    // A third species is refused in the stabled pasture but placed in the other one.
    await expect(row(stabled, /Cattle/i).getByRole('button', { name: '+', exact: true })).toBeDisabled()
    await row(plain, /Cattle/i).getByRole('button', { name: '+', exact: true }).click()
    await expect(plain.locator('div.pasture-count .res-icon-cattle')).toBeVisible()

    await panel.getByRole('button', { name: 'Confirm', exact: true }).click()
    await expect(panel).toHaveCount(0)
    for (const client of [page, observer]) {
      await expect.poll(() => client.evaluate(() => window.mixedPasturePayload?.state.players[0]!.pastures[0]))
        .toMatchObject({ animalType: null, animalCount: 4, animalCounts: { sheep: 2, boar: 2 } })
      await expect.poll(() => client.evaluate(() => window.mixedPasturePayload?.state.players[0]!.resources))
        .toMatchObject({ sheep: 2, boar: 2, cattle: 2 })
    }
    await page.reload()
    const reloaded = page.locator('[data-farm-tile-key="0-4"][data-farm-tile-player="p1"] div.pasture-count')
    await expect(reloaded.locator('.res-icon-sheep')).toBeVisible()
    await expect(reloaded.locator('.res-icon-boar')).toBeVisible()
    await page.screenshot({ path: testInfo.outputPath('friendly-pastures.png'), fullPage: true })
  } finally {
    await observer.close()
  }
})

test('a stored mix that lost its permission is split in the reorganization panel and confirmed', async ({ page, browser, request }) => {
  const observer = await browser.newPage()
  try {
    await joinClients([page, observer], request)
    const session = fixture(false)
    try {
      const loaded = await command(page, { type: 'loadGame', state: session.withCtx(() => serializeState(session.state, {})) })
      expect(loaded.receipt.outcome.ok).toBe(true)
    } finally { session.dispose() }

    await page.locator('[data-action-id="day-laborer"] button').first().click()
    const panel = page.locator('.interaction-reorg-panel')
    await expect(panel).toBeVisible()
    const stabled = page.locator('[data-farm-tile-key="0-4"][data-farm-tile-player="p1"]')
    const plain = page.locator('[data-farm-tile-key="2-4"][data-farm-tile-player="p1"]')
    const row = (tile: typeof stabled, name: RegExp) => tile.locator('.pasture-control-row').filter({ hasText: name })
    for (let i = 0; i < 2; i++) await row(stabled, /Boar|Pig/i).getByRole('button', { name: '-', exact: true }).click()
    await expect(stabled.locator('div.pasture-count .res-icon-boar')).toHaveCount(0)
    await expect(stabled.locator('div.pasture-count .res-icon-sheep')).toBeVisible()
    for (let i = 0; i < 2; i++) await row(plain, /Boar|Pig/i).getByRole('button', { name: '+', exact: true }).click()

    await panel.getByRole('button', { name: 'Confirm', exact: true }).click()
    await expect(panel).toHaveCount(0)
    for (const client of [page, observer]) {
      await expect.poll(() => client.evaluate(() => window.mixedPasturePayload?.state.players[0]!.pastures))
        .toEqual([
          expect.objectContaining({ animalType: 'sheep', animalCount: 2 }),
          expect.objectContaining({ animalType: 'boar', animalCount: 2 }),
        ])
      await expect.poll(() => client.evaluate(() => window.mixedPasturePayload?.state.players[0]!.resources))
        .toMatchObject({ sheep: 2, boar: 2 })
    }
  } finally {
    await observer.close()
  }
})
