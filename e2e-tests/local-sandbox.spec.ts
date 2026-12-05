// @covers client/local-sandbox/
// @covers client/sandbox/
import { test, expect, type Page } from '@playwright/test'
import type { PersistedLocalGame } from '../client/local-sandbox/protocol'
import { createPaperKnifeSelection, paperKnifeCandidates } from '../server/__tests__/_helpers/outcome-rehearsal-fixture'
import { serializeSessionSnapshot } from '../shared/session/serialization'

// Browser-local workshop sandbox, the only place Workshop code runs (ADR 0052).
// The engine and custom card code run in a Worker inside an opaque-origin
// iframe — no server round-trips.
//
// Runaway-card timeout recovery is pinned by
// client/local-sandbox/__tests__/local-transport.test.ts.
// This spec covers what only a real browser proves: local boot with zero server
// calls inside the opaque engine frame, dev-panel dispatch through the worker,
// and IndexedDB resume on reload.

const CONFIG = {
  // A native Card Source forces the worker to compile (typescript) and
  // register it — a real-browser proof that new Function works.
  cards: [{
    cardType: 'minor',
    cardJson: { id: 'CUSTOM_E2ECard', name: 'E2E Card', deck: 'CUSTOM', number: 0, desc: ['E2E'] },
    source: [
      "import { defineMinorCard } from '../card-source'",
      "import { gainLeaf } from '../helpers/pay-gain-node'",
      "const CARD_ID = 'CUSTOM_E2ECard'",
      'export const CUSTOM_E2ECard = defineMinorCard({',
      "  meta: { id: CARD_ID, name: 'E2E Card', deck: 'community', number: 0, desc: ['E2E'] },",
      '  impl: { effect: { id: CARD_ID, onReturnHome: () => gainLeaf(CARD_ID, { food: 1 }) } },',
      '})',
    ].join('\n'),
    artUrl: null,
  }],
  playerCount: 2,
  seed: 42,
}

const sandboxUrl = '/?page=game&player=p1&embedded=1&devMode=1&localSandbox=1'

const seedAndOpen = async (page: Page): Promise<string[]> => {
  const gameApiCalls: string[] = []
  page.on('request', (req) => {
    if (req.url().includes('/api/game/')) gameApiCalls.push(req.url())
  })
  // devMode + player=p1 → the dev auth shortcut sets user.id to 'p1', so the
  // owner-scoped stash key must match (GameContainerApi uses user?.id ?? 'anon').
  await page.addInitScript((config) => {
    const key = 'open-agricola-local-sandbox-config'
    if (!sessionStorage.getItem(key)) {
      sessionStorage.setItem(key, JSON.stringify({ owner: 'p1', config }))
    }
  }, CONFIG)
  await page.goto(sandboxUrl)
  await expect(page.locator('.action-board, [class*="ActionBoard"]').first())
    .toBeVisible({ timeout: 30_000 })
  return gameApiCalls
}

const addWoodToPlayerA = async (page: Page, amount: number) => {
  await page.locator('.dev-field', { hasText: '资源类型' }).getByRole('combobox').selectOption('wood')
  await page.locator('.dev-field', { hasText: '数量' }).getByRole('spinbutton').fill(String(amount))
  await page.getByRole('button', { name: '增加资源' }).click()
}

const readSave = (page: Page) =>
  page.evaluate(() => new Promise<PersistedLocalGame | undefined>((resolve, reject) => {
    const open = indexedDB.open('open-agricola-local-sandbox')
    open.onupgradeneeded = () => open.transaction?.abort()
    open.onerror = () => resolve(undefined)
    open.onsuccess = () => {
      const db = open.result
      const tx = db.transaction('games', 'readonly')
      const request = tx.objectStore('games').get('current:p1')
      request.onerror = () => reject(request.error)
      request.onsuccess = () => resolve(request.result)
      tx.oncomplete = () => db.close()
    }
  }))

const expectSavedWood = async (page: Page, amount: number) => {
  await expect.poll(async () => (await readSave(page))?.serializedState.state.players[0]?.resources.wood).toBe(amount)
}

test.describe('browser-local sandbox', () => {
  test('boots locally with zero server calls and both seats visible', async ({ page }) => {
    const gameApiCalls = await seedAndOpen(page)
    // Debug viewer renders every seat — a single player drives all of them.
    await expect(page.locator('.farm-header', { hasText: '玩家 1' }).first()).toBeVisible()
    await expect(page.locator('.farm-header', { hasText: '玩家 2' }).first()).toBeVisible()
    expect(gameApiCalls, `unexpected server calls: ${gameApiCalls.join(', ')}`).toEqual([])
    // The engine Worker lives in one hidden opaque frame whose CSP blocks the network.
    const engineFrame = page.locator('iframe[sandbox="allow-scripts"]')
    await expect(engineFrame).toHaveCount(1)
    expect(await engineFrame.getAttribute('srcdoc')).toContain("connect-src 'none'")
  })

  test('dev panel dispatches through the worker and IndexedDB resumes after reload', async ({ page }) => {
    await seedAndOpen(page)
    const playerAHeader = page.locator('.farm-header', { hasText: '玩家 1' }).first()

    // devSetResources through the local worker (adds to the first player's wood: 0 -> 88).
    await addWoodToPlayerA(page, 88)
    await expect(playerAHeader).toContainText('88')

    await expectSavedWood(page, 88)
    page.once('dialog', (d) => { void d.accept() }) // "continue previous game?"
    await page.reload()

    // The board comes back from the persisted snapshot with the wood intact.
    await expect(page.locator('.action-board, [class*="ActionBoard"]').first())
      .toBeVisible({ timeout: 30_000 })
    await expect(page.locator('.farm-header', { hasText: '玩家 1' }).first()).toContainText('88')
  })

  test('reload drops a private A003_PaperKnife rehearsal and keeps the rejected automatic selection', async ({ page }) => {
    const gameApiCalls = await seedAndOpen(page)
    const session = createPaperKnifeSelection()
    try {
      await page.locator('.dev-row input[type=file]').setInputFiles({
        name: 'selection.json', mimeType: 'application/json',
        buffer: Buffer.from(JSON.stringify(serializeSessionSnapshot(session.state, session))),
      })
    } finally { session.dispose() }
    const hand = page.locator('[data-interaction-focus="occupation-hand"][data-focus-player="p1"]')
    const bar = page.locator('.interaction-bar')
    const entry = bar.getByRole('button', { name: '演练所有结果' })
    await expect(entry).toBeVisible()
    await expect(bar.getByTestId('occupation-hand-confirm')).toHaveCount(0)
    await expect(bar.getByRole('status')).toContainText('这次行动必须完成住宅翻修。')
    // Wait for the real rejection to reach IndexedDB before inspecting the fork.
    await expect.poll(async () => (await readSave(page))?.serializedState.state.events.at(-1)?.type).toBe('continuation.restored')
    const before = (await readSave(page))!.serializedState.state
    await entry.click()
    const progress = page.getByTestId('outcome-rehearsal-progress')
    const privateLog = page.getByRole('heading', { name: '演练日志（仅自己可见）' })
    await expect(progress).toContainText('1/3')
    await expect(privateLog).toBeVisible()
    await expect(page.getByRole('button', { name: '放弃演练' })).toBeVisible()
    page.once('dialog', dialog => { void dialog.accept() })
    await page.reload()
    await expect(bar.getByRole('alert')).toContainText('当前行动的必做后续尚未确定可以完成', { timeout: 30_000 })
    for (const cardId of paperKnifeCandidates) await expect(hand.locator(`[data-card-anchor="${cardId}"]`)).toBeVisible()
    await expect(bar.getByTestId('occupation-hand-confirm')).toHaveCount(0)
    await expect(progress).toHaveCount(0)
    await expect(privateLog).toHaveCount(0)
    await expect(entry).toHaveCount(0)
    const resumed = (await readSave(page))!.serializedState.state
    expect(resumed.rngTick).toBe(before.rngTick)
    expect(resumed.events).toEqual(before.events)
    expect(gameApiCalls).toEqual([])
  })

  for (const restart of ['explicit restart', 'declining resume']) {
    test(`a rejected Classic setup preserves the saved game after ${restart}`, async ({ page }) => {
      await seedAndOpen(page)
      await addWoodToPlayerA(page, 88)
      await expectSavedWood(page, 88)

      await page.evaluate(config => {
        sessionStorage.setItem('open-agricola-local-sandbox-config', JSON.stringify({
          owner: 'p1',
          config: { ...config, cardEdition: 'classic', enableCommunityDeck: true },
        }))
      }, CONFIG)
      const alerts: string[] = []
      let resume = false
      page.on('dialog', dialog => {
        if (dialog.type() === 'confirm' && !resume) {
          void dialog.dismiss()
          return
        }
        if (dialog.type() === 'alert') alerts.push(dialog.message())
        void dialog.accept()
      })

      await page.goto(restart === 'explicit restart' ? `${sandboxUrl}&freshSandbox=1` : sandboxUrl)
      await expect.poll(() => alerts).toEqual([expect.stringMatching(/classic/i)])
      await expect(page).not.toHaveURL(/freshSandbox/)
      await expectSavedWood(page, 88)

      resume = true
      await page.reload()
      await expect(page.locator('.farm-header', { hasText: '玩家 1' }).first()).toContainText('88', { timeout: 30_000 })
    })
  }
})
