// @covers client/contexts/
import { expect, test } from '@playwright/test'
import { initStagedDraftState } from '../shared/draft/draft-manager'
import { BACKEND_URL, FRONTEND_URL, finishHotseatOpening, getJson, postJson } from './fixtures'

const sandboxUrl = `${FRONTEND_URL}/?page=game&player=p1&embedded=1&devMode=1`

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('open-agricola-locale-v2', 'en'))
})

test('season occupants and borrowed card owners localize generated names', async ({ page, request }) => {
  await postJson(request, `${BACKEND_URL}/api/game/new`, { seed: 936, maxPlayers: 2, enableThroughTheSeasons: true })
  const { state } = await getJson(request, `${BACKEND_URL}/api/game/state`)
  state.phase = 'playing'
  state.currentPlayerIndex = 0
  for (const player of state.players) {
    player.minorHand = ['__test_placeholder__']
    player.occupationHand = ['__test_placeholder__']
  }
  state.players[0].name = 'Player 2'
  state.players[0].nameIsDefault = false
  state.players[1].minorPlayed = ['M033_NightPasture']
  state.actionSpaces.find((space: { id: string }) => space.id === 'season-winter-romantic-evening').takenBy = [
    { playerId: 'p2', workerId: state.players[1].workers[0].id },
  ]
  state.players[0].borrowedPlayedCardAnimalZones = [{
    id: 'card:M033_NightPasture:owner:p2:animalOwner:p1', zoneType: 'card', cardId: 'M033_NightPasture',
    ownerPlayerId: 'p2', animalOwnerPlayerId: 'p1', displayOwnerName: 'Player 2',
    displaySource: 'borrowed-played-card', animalType: null, animalCount: 0, capacity: 1,
  }]
  expect((await postJson(request, `${BACKEND_URL}/api/game/load`, { state })).ok).toBe(true)
  await page.goto(sandboxUrl, { waitUntil: 'domcontentloaded' })
  await expect(page.locator('.seasons-board__worker')).toHaveAccessibleName('Player 2')
  await expect(page.locator('.seasons-board__worker')).toHaveAttribute('title', 'Player 2')
  await expect(page.locator('.borrowed-played-card-owner')).toHaveText('Player 2')
  await expect(page.locator('.player-tabs__name').first()).toContainText('Player 2')
})

test('dev lobby creates a hotseat room and preserves identity after reload', async ({ page }) => {
  await page.goto(`${FRONTEND_URL}/?player=p1&devMode=1`)
  await page.getByRole('button', { name: 'Local Hotseat', exact: true }).click()
  await page.getByRole('button', { name: 'Start Hotseat Game', exact: true }).click()
  const handoff = page.getByRole('dialog', { name: 'Hotseat handoff' })
  await expect(handoff).toBeVisible({ timeout: 15000 })
  await expect(handoff).toContainText(/Pass the device to Player [12]\./)
  await finishHotseatOpening(page)
  const url = new URL(page.url())
  expect(url.searchParams.get('player')).toBe('p1')
  expect(url.searchParams.get('devMode')).toBe('1')
  expect(url.searchParams.get('hotseat')).toBe('1')
  expect(url.searchParams.get('room')).toBeTruthy()
  await expect(page.locator('.game-layout')).toBeVisible()
  await page.reload()
  await expect(handoff).toBeVisible({ timeout: 15000 })
  await expect(handoff).toContainText('Pass the device to Player 1.')
  await handoff.getByRole('button', { name: /continue$|，开始$/ }).click()
  await expect(page.locator('.game-layout')).toBeVisible()
  await page.locator('.action-card-holder[data-action-id="forest"]').click()
  await page.getByRole('button', { name: 'Confirm switch', exact: true }).click()
  await expect(handoff).toBeVisible({ timeout: 15000 })
  await expect(handoff).toContainText('Player 2')
})

for (const [stage, prompt] of [
  ['standard', 'Pick 1 occupation + 1 minor improvement, then confirm.'],
  ['occupation', 'Pick 1 occupation, then confirm.'],
  ['farmersOfTheMoorMinor', 'Pick 1 Farmers of the Moor minor improvement, then confirm.'],
  ['publishedMinor', 'Pick 1 minor improvement, then confirm.'],
] as const) {
  test(`English draft renders the ${stage} stage and translated card faces`, async ({ page, request }) => {
    await postJson(request, `${BACKEND_URL}/api/game/new`, { seed: 931, maxPlayers: 2 })
    const { state } = await getJson(request, `${BACKEND_URL}/api/game/state`)
    state.phase = 'draft'
    const occupations = ['A092_AdoptiveParents', 'C095_BasketWeaver', 'B089_Groom']
    const minors = stage === 'farmersOfTheMoorMinor'
      ? ['M015_PeatBurnOff', 'M047_BogForest', 'M065_FireBrigade']
      : ['D018_SteamPlow', 'E080_RockGarden', 'A042_ForestLakeHut']
    state.draft = initStagedDraftState(['p1', 'p2'], [{
      kind: stage, poolSize: 3, totalRounds: 3,
      pools: {
        p1: { occ: stage === 'standard' || stage === 'occupation' ? occupations : [], minor: stage === 'occupation' ? [] : minors },
        p2: {
          occ: stage === 'standard' || stage === 'occupation' ? ['A106_SlurrySpreader', 'A104_WoodHarvester', 'A100_Curator'] : [],
          minor: stage === 'occupation' ? [] : stage === 'farmersOfTheMoorMinor'
            ? ['M073_StockBreedingPrize', 'M109_Malthouse', 'M118_TimberMill']
            : ['A001_Shelter', 'A051_DriftNetBoat', 'A022_Telegram'],
        },
      },
    }])
    expect((await postJson(request, `${BACKEND_URL}/api/game/load`, { state })).ok).toBe(true)
    await page.goto(sandboxUrl)
    const dialog = page.getByRole('dialog', { name: 'Card draft' })
    await expect(dialog).toBeVisible()
    await expect(dialog).toContainText('Draft — Round 1 / 3')
    await expect(dialog).toContainText(prompt)
    await expect(dialog.getByRole('button', { name: 'Confirm picks' })).toBeVisible()
    const faces = dialog.locator('.player-card-inner')
    for (const face of await faces.all()) {
      await expect(face.locator('.card-title')).not.toHaveText('')
      await expect(face.locator('.card-desc')).not.toContainText(/[\u4e00-\u9fff]/)
    }
    if (stage === 'standard') {
      await expect(dialog).toContainText('Adoptive Parents')
      await dialog.locator('[data-id="A092_AdoptiveParents"]').click()
      await dialog.locator('[data-id="D018_SteamPlow"]').click()
      await dialog.getByRole('button', { name: 'Confirm picks' }).click()
      await expect(dialog.locator('.draft-overlay-status')).toHaveText('Waiting for cards')
      await expect(dialog.getByRole('status')).toContainText('Player 2')
    }
  })
}

test('spring interaction and breeding log use English season/action names without debug events', async ({ page, request }) => {
  await postJson(request, `${BACKEND_URL}/api/game/new`, { seed: 9, maxPlayers: 2, enableThroughTheSeasons: true })
  const { state } = await getJson(request, `${BACKEND_URL}/api/game/state`)
  state.phase = 'playing'
  state.currentPlayerIndex = 0
  state.throughTheSeasons = { startSeason: 'spring', currentSeason: 'spring' }
  for (const player of state.players) {
    player.minorHand = ['__test_placeholder__']
    player.occupationHand = ['__test_placeholder__']
  }
  const first = state.players[0]
  first.resources.grain = 1
  first.resources.sheep = 2
  first.fields = [{ row: 0, col: 0, stacks: [] }]
  first.pastures = [{ id: 'pen', size: 2, tiles: [{ row: 0, col: 1 }, { row: 0, col: 2 }], stables: 0, animalType: 'sheep', animalCount: 2 }]
  first.fenceSegments = ['H-0-1', 'H-0-2', 'H-1-1', 'H-1-2', 'V-0-1', 'V-0-3'].map(edge => ({ edge, type: 'fence', source: { kind: 'own', ownerPlayerId: first.id } }))
  expect((await postJson(request, `${BACKEND_URL}/api/game/load`, { state })).ok).toBe(true)
  await page.goto(sandboxUrl)
  await expect(page.locator('.seasons-board__token')).toHaveText('Sp')
  await page.locator('.seasons-board__space-button[data-season="spring"]').click()
  await expect(page.locator('.interaction-bar')).toContainText('Triggered by Spring')
  await page.getByRole('button', { name: '1 Sheep Breed', exact: true }).click()
  await expect(page.locator('.action-log')).toContainText('Spring triggered (Breed)')
  await expect(page.locator('.action-log')).not.toContainText(/through-the-seasons:|farm\.animalBred|actor=|seq=|\(breed\)/)
})

test('completed fathers and the infirmary restriction have English labels', async ({ page, request }, testInfo) => {
  await postJson(request, `${BACKEND_URL}/api/game/new`, { seed: 931, maxPlayers: 2, enableParentCards: true, enableFarmersOfTheMoor: true, allowIncompleteFarmersOfTheMoorMinorDeal: true })
  const { state } = await getJson(request, `${BACKEND_URL}/api/game/state`)
  state.phase = 'playing'
  state.parentSelection = null
  state.players[0].parentCards = { mother: 'PR01', father: 'PS01' }
  state.players[0].cardStates.PS01 = { extraData: { fatherCompletedTier: 1 }, infobox: 'Completed' }
  for (const player of state.players) {
    player.minorHand = ['__test_placeholder__']
    player.occupationHand = ['__test_placeholder__']
  }
  const sickPlayer = state.players[1]
  const sickWorkers = sickPlayer.workers.filter((worker: { isActive: boolean }) => worker.isActive)
  sickPlayer.sickWorkerIds = sickWorkers.map((worker: { id: string }) => worker.id)
  const infirmary = state.actionSpaces.find((space: { id: string }) => space.id === 'moor-infirmary')
  infirmary.takenBy = sickWorkers.map((worker: { id: string; isActive: boolean }) => {
    worker.isActive = false
    return { playerId: sickPlayer.id, workerId: worker.id }
  })
  expect((await postJson(request, `${BACKEND_URL}/api/game/load`, { state })).ok).toBe(true)
  await page.goto(sandboxUrl)
  await expect(page.locator('.parent-card-infobox')).toHaveText('Completed')
  const father = page.locator('.parent-card-face--father').first()
  await father.screenshot({ path: 'output/playwright/completed-parent.png' })
  const completionSize = await father.evaluate(element => ({
    card: element.getBoundingClientRect().height,
    badge: element.querySelector('.parent-card-infobox')!.getBoundingClientRect().height,
  }))
  expect(completionSize.badge).toBeLessThan(completionSize.card / 4)
  const infirmaryCard = page.locator('[data-action-id="moor-infirmary"]')
  const restriction = infirmaryCard.getByText('Sick: here only; healthy: allowed', { exact: true })
  const menu = page.locator('.header-action-btn[aria-expanded]')
  const workers = infirmaryCard.locator('.action-farmer-stack')
  for (const style of ['meadow', 'valley', 'ink']) {
    await menu.click()
    await page.locator(`[data-landscape-option="${style}"]`).click()
    await menu.click()
    await expect(page.locator('.board-action .board-landscape')).toHaveAttribute('data-art', style)
    await infirmaryCard.scrollIntoViewIfNeeded()
    await expect(restriction).toBeVisible()
    await expect(workers).toHaveCount(2)
    await infirmaryCard.screenshot({ path: testInfo.outputPath(`infirmary-${style}.png`) })
    const overlaps = await infirmaryCard.evaluate(card => {
      const labels = ['.action-header', '.action-desc'].map(selector => card.querySelector(selector)!.getBoundingClientRect())
      return Array.from(card.querySelectorAll('.action-farmer-stack')).filter(worker => {
        const marker = worker.getBoundingClientRect()
        return labels.some(label => label.left < marker.right && marker.left < label.right &&
          label.top < marker.bottom && marker.top < label.bottom)
      }).length
    })
    expect(overlaps, style).toBe(0)
  }
})

test('winter payments fly to supply with negative amounts and a localized source', async ({ page, request }) => {
  await postJson(request, `${BACKEND_URL}/api/game/new`, { seed: 931, maxPlayers: 2, enableThroughTheSeasons: true })
  const { state } = await getJson(request, `${BACKEND_URL}/api/game/state`)
  state.phase = 'playing'
  state.currentPlayerIndex = 0
  state.throughTheSeasons = { startSeason: 'winter', currentSeason: 'winter' }
  for (const player of state.players) {
    player.minorHand = ['__test_placeholder__']
    player.occupationHand = ['__test_placeholder__']
  }
  state.players[0].resources.food = 6
  state.players[0].resources.wood = 2
  expect((await postJson(request, `${BACKEND_URL}/api/game/load`, { state })).ok).toBe(true)
  await page.goto(sandboxUrl)
  await expect(page.locator('.game-layout')).toBeVisible()
  await page.evaluate(() => {
    const observer = new MutationObserver(() => {
      const counts = [...document.querySelectorAll('.public-event-resource-animation[data-to-kind="supply"] .resource-chip-count')]
        .map(node => node.textContent)
      if (counts.length) document.documentElement.dataset.paymentAmounts = counts.join(',')
    })
    observer.observe(document.body, { childList: true, subtree: true })
  })
  await page.locator('.seasons-board__space-button[data-season="winter"]').click()
  await expect.poll(() => page.locator('html').getAttribute('data-payment-amounts')).toContain('−2')
  await expect.poll(() => page.locator('html').getAttribute('data-payment-amounts')).toContain('−6')
  await expect(page.locator('.action-log')).toContainText('Winter')
  await expect(page.locator('.action-log')).toContainText('Pay Resources')
  await expect(page.locator('.action-log')).not.toContainText(/through-the-seasons:|\(pay\)/)
})
