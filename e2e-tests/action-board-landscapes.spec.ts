// @covers client/components/board/
import { expect, test, type APIRequestContext, type Locator, type Page } from '@playwright/test'
import { createWorkSession } from '../server/__tests__/_helpers/session-fixtures'
import { serializeState } from '../shared/session/serialization'
import { authenticateRoomClient, joinRoomClients, roomDriver } from './room-command-driver'
import { createInitialState } from '../shared/session/state-bootstrap'
import { BACKEND_URL, FRONTEND_URL, postJson } from './fixtures'

const styles = ['meadow', 'valley', 'ink'] as const

async function startTable(
  page: Page, request: APIRequestContext, playerCount: number,
  moor = false, round = 14, season: 'winter' | 'summer' | false = false, occupied: string[] = [],
) {
  const options = {
    seed: 6069, playerCount, customCardIds: [], enableThroughTheSeasons: !!season,
    enableFarmersOfTheMoor: moor, allowIncompleteFarmersOfTheMoorMinorDeal: true,
  }
  expect((await postJson(request, BACKEND_URL + '/api/game/new-sandbox', options)).ok).toBe(true)
  const state = createInitialState(options.seed, options)
  state.round = round
  if (season) state.throughTheSeasons = { startSeason: 'summer', currentSeason: season }
  occupied.forEach((id, index) => {
    const player = state.players[index]
    const space = state.actionSpaces.find(item => item.id === id)!
    space.takenBy = [...space.takenBy, { playerId: player.id, workerId: player.workers[0].id }]
    space.resources = {}
  })
  for (const player of state.players) {
    player.minorHand = ['B057_Scullery']
    player.occupationHand = ['A102_Grocer']
  }
  expect((await postJson(request, BACKEND_URL + '/api/game/load', { state })).ok).toBe(true)
  await page.goto('/?page=game&player=p1&embedded=1&devMode=1')
  const board = page.locator('.board-action .action-board')
  await expect(board.locator('.board-landscape[data-art]')).toBeVisible()
  return board
}

const geometry = (board: Locator) => board.locator('.action-card-holder').evaluateAll(elements =>
  elements.map(el => {
    const rect = (el.classList.contains('round') ? el.parentElement : el) as HTMLElement
    return [el.getAttribute('data-action-id'), rect.offsetLeft, rect.offsetTop, rect.offsetWidth, rect.offsetHeight]
  }))

const menu = (page: Page) => page.locator('.header-action-btn[aria-expanded]')
const motion = (page: Page) => page.locator('.header-menu').getByRole('switch')
const frame = (board: Locator) => board.locator('.board-landscape canvas').last().evaluate(canvas =>
  (canvas as HTMLCanvasElement).toDataURL())

for (const n of [1, 2, 3, 4, 5, 6]) {
  test(`animated scenery follows all revealed actions at ${n} seats`, async ({ page, request }) => {
    const moor = n === 2 || n === 5
    await page.setViewportSize({ width: n === 6 ? 390 : 1440, height: 1030 })
    await page.addInitScript(locale => localStorage.setItem('open-agricola-locale-v2', locale), n % 2 ? 'zh' : 'en')
    const board = await startTable(page, request, n, moor)
    await expect(board.locator('.round')).toHaveCount(14)
    const original = await geometry(board)
    expect(original).toHaveLength([0, 24, 24, 28, 30, 35, 40][n] + (moor ? n === 2 ? 2 : 1 : 0))
    for (const style of styles) {
      await menu(page).click()
      const choices = page.locator('.header-menu [data-landscape-option]')
      await expect(choices).toHaveText(n % 2 ? ['田园', '河谷', '村庄'] : ['Meadow', 'Valley', 'Village'])
      await expect(motion(page)).toHaveAccessibleName(n % 2 ? '版图动画' : 'Board animations')
      await expect(motion(page)).toBeChecked()
      const option = page.locator(`[data-landscape-option="${style}"]`)
      await option.click()
      await expect(option).toHaveAttribute('aria-pressed', 'true')
      await expect(page.locator('.board-appearance [aria-pressed="true"]')).toHaveCount(1)
      await menu(page).click()
      await expect(board.locator('.board-landscape')).toHaveAttribute('data-art', style)
      await board.scrollIntoViewIfNeeded()
      await expect(board.locator('.board-landscape')).toHaveCSS('pointer-events', 'none')
      expect(await geometry(board)).toEqual(original)
      const first = await frame(board)
      await expect.poll(async () => (await frame(board)) !== first).toBe(true)
      const overflow = await board.locator('.action-card, .action-desc, .action-header').evaluateAll(elements =>
        elements.filter(el => el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1)
          .map(el => el.closest('[data-action-id]')?.getAttribute('data-action-id')))
      expect(overflow).toEqual([])
    }
    if (n === 6) {
      await page.locator('.action-board-precision-toggle').click()
      await expect(page.locator('.action-board-wrapper')).toHaveClass(/--precision/)
      expect(await geometry(board)).toEqual(original)
    }
  })
}

for (const { label, occupied, moor = false } of [
  { label: 'rounds and construction', occupied: ['major-improvement', 'wish-children', 'cultivation', 'forest', 'fishing', 'farm-expansion'] },
  { label: 'lessons and trade', occupied: ['lessons', 'lessons-56-2f', 'lessons-56-variable', 'resource-market-56', 'resource-trade-6', 'day-laborer'] },
  { label: 'the Infirmary', moor: true, occupied: Array<string>(6).fill('moor-infirmary') },
]) {
  test(`six player colors leave the action names and costs visible for ${label}`, async ({ page, request }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    const board = await startTable(page, request, 6, moor, 14, false, occupied)
    const farmers = board.locator('.action-farmer')
    await expect(farmers).toHaveCount(6)
    for (const style of styles) {
      await menu(page).click()
      await page.locator(`[data-landscape-option="${style}"]`).click()
      await menu(page).click()
      await expect(board.locator('.board-landscape')).toHaveAttribute('data-art', style)
      const covered = await farmers.evaluateAll(nodes => nodes.flatMap(farmer => {
        const holder = farmer.closest<HTMLElement>('.action-card-holder')!
        const marker = farmer.getBoundingClientRect()
        return Array.from(holder.querySelectorAll('.action-header, .action-desc')).flatMap(label => {
          const text = label.getBoundingClientRect()
          const x = Math.min(text.right, marker.right) - Math.max(text.left, marker.left)
          const y = Math.min(text.bottom, marker.bottom) - Math.max(text.top, marker.top)
          return x > 1 && y > 1 ? [holder.dataset.actionId] : []
        })
      }))
      expect(covered, style).toEqual([])
    }
  })
}

function inspectBoard(board: Locator, actingSpaces?: string[]) {
  return board.evaluate((root, available) => {
    const [base, motion] = root.querySelectorAll<HTMLCanvasElement>('.board-landscape canvas')
    const region = (canvas: HTMLCanvasElement, plot: HTMLElement, inset: number) => {
      const x = canvas.width / root.clientWidth
      const y = canvas.height / root.clientHeight
      return canvas.getContext('2d')!.getImageData(
        (plot.offsetLeft + inset) * x, (plot.offsetTop + inset) * y,
        (plot.offsetWidth - 2 * inset) * x, (plot.offsetHeight - 2 * inset) * y,
      ).data
    }
    const issues: string[] = []
    let day = 0
    for (const button of root.querySelectorAll<HTMLButtonElement>('.action-card')) {
      const holder = button.closest<HTMLElement>('.action-card-holder')!
      const id = holder.dataset.actionId!
      const plot = holder.closest<HTMLElement>('.turn-action-container') ?? holder
      const disabled = available ? !available.includes(id) : button.disabled
      if (!available && !disabled && id !== 'day-laborer') continue
      const pixels = region(base, plot, 15)
      if (id === 'fishing') {
        const scale = base.width / root.clientWidth
        const ice = base.getContext('2d')!.getImageData(
          (plot.offsetLeft - 10) * scale, (plot.offsetTop + 10) * scale, (plot.offsetWidth + 21) * scale, 25 * scale,
        ).data
        if (ice.some((v, i) => i % 4 < 2 && Math.abs(v - ice[i + 1]) > 4)) issues.push('ice color')
      }
      const animation = region(motion, plot, 1)
      const colorful = pixels.some((v, i) => i % 4 < 2 && Math.abs(v - pixels[i + 1]) > 4)
      if (colorful === disabled) issues.push(id + ' color')
      if (disabled && animation.some(Boolean)) issues.push(id + ' motion')
      if (id === 'day-laborer') day = animation.reduce((hash, v) => Math.imul(hash ^ v, 16777619), 0)
    }
    const scale = motion.width / root.clientWidth
    const mill = motion.getContext('2d')!.getImageData(
      (root.clientWidth - 155) * scale, 329 * scale, 60 * scale, 60 * scale,
    ).data.reduce((hash, v) => Math.imul(hash ^ v, 16777619), 0)
    return { issues, day, mill }
  }, actingSpaces)
}

test('unavailable plots are gray and still while nearby work and weather move', async ({ page, request }) => {
  const board = await startTable(page, request, 6, false, 11, 'winter', ['forest'])
  const inspect = () => inspectBoard(board)
  await expect(board.locator('.round .action-card:disabled').first()).toBeVisible()
  await expect(board.locator('[data-action-id="fishing"] button')).toBeDisabled()
  await expect(board.locator('[data-action-id="forest"] .farmer-holder')).toBeVisible()
  await expect(board.locator('[data-action-id="day-laborer"] button')).toBeEnabled()
  for (const style of styles) {
    await menu(page).click()
    await page.locator(`[data-landscape-option="${style}"]`).click()
    await menu(page).click()
    await expect(board.locator('.board-landscape')).toHaveAttribute('data-art', style)
    await board.scrollIntoViewIfNeeded()
    const first = await inspect()
    expect(first.issues, style).toEqual([])
    await expect.poll(async () => (await inspect()).day).not.toBe(first.day)
    expect((await inspect()).issues, style).toEqual([])
  }
})

test('the longest lesson fee stays beside the occupation card without the game font', async ({ page, request }) => {
  await page.route('**/fonts/**', route => route.abort())
  await page.addInitScript(() => localStorage.setItem('open-agricola-locale-v2', 'zh'))
  const board = await startTable(page, request, 6)
  const lesson = board.locator('[data-action-id="lessons-56-variable"] .action-desc')
  await expect(lesson.locator('.res-icon-occupation')).toBeVisible()
  const inline = await lesson.evaluate(el => {
    const fee = el.querySelector('.action-icon-fees')!.getBoundingClientRect()
    const card = el.querySelector('.res-icon-occupation')!.getBoundingClientRect()
    return fee.right <= card.left && fee.bottom > card.top && fee.top < card.bottom && el.scrollWidth <= el.clientWidth + 1
  })
  expect(inline).toBe(true)
})

test('reduced motion, play, pause and selection survive reload without revealing future rounds', async ({ page, request }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const board = await startTable(page, request, 5, false, 3)
  await menu(page).click()
  await expect(motion(page)).not.toBeChecked()
  await page.locator('.header-menu input[type=checkbox]').first().click()
  await expect(board.locator('.turn-number-placeholder')).toHaveCount(11)
  const selected = 'ink'
  await page.locator(`[data-landscape-option="${selected}"]`).click()
  await expect(board.locator('.board-landscape')).toHaveAttribute('data-art', selected)
  const initial = await frame(board)
  await page.waitForTimeout(180)
  expect((await frame(board)) === initial).toBe(true)
  await motion(page).press('Space')
  await expect(motion(page)).toBeChecked()
  await expect.poll(async () => (await frame(board)) !== initial).toBe(true)
  await motion(page).click()
  await expect(motion(page)).not.toBeChecked()
  const paused = await frame(board)
  await page.waitForTimeout(180)
  expect((await frame(board)) === paused).toBe(true)
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.reload()
  await expect(board.locator('.board-landscape')).toHaveAttribute('data-art', selected)
  const restored = await frame(board)
  await page.waitForTimeout(180)
  expect((await frame(board)) === restored).toBe(true)
  await menu(page).click()
  await expect(motion(page)).not.toBeChecked()
})

test('village loads a single compact action sheet', async ({ page, request }) => {
  const sheets: string[] = []
  page.on('request', req => {
    const path = new URL(req.url()).pathname
    if (path.includes('/landscapes/ink-')) sheets.push(path.split('/').pop()!)
  })
  const board = await startTable(page, request, 6)
  await menu(page).click()
  await page.locator('[data-landscape-option="ink"]').click()
  await expect(board.locator('.board-landscape')).toHaveAttribute('data-art', 'ink')
  expect(sheets.sort()).toEqual([
    'ink-actions.webp', 'ink-countryside.webp', 'ink-homesteads.webp', 'ink-places.webp', 'ink-sites.webp',
  ])
})

test('the previous board stays visible while replacement artwork loads', async ({ page, request }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const board = await startTable(page, request, 6)
  const layer = board.locator('.board-landscape')
  const original = await frame(board)
  let release!: () => void
  const pending = new Promise<void>(resolve => { release = resolve })
  await page.route('**/assets/landscapes/ink-*', async route => {
    await pending
    await route.abort()
  })
  await menu(page).click()
  const ink = page.locator('[data-landscape-option="ink"]')
  try {
    await ink.click()
    await expect(ink).toHaveAttribute('aria-pressed', 'true')
    expect(await layer.getAttribute('data-art')).toBe('meadow')
    expect(await frame(board)).toBe(original)
  } finally {
    release()
  }
  await expect(page.locator('[data-landscape-option="meadow"]')).toHaveAttribute('aria-pressed', 'true')
  await motion(page).click()
  await expect(layer).toHaveAttribute('data-art', 'meadow')
  await page.unroute('**/assets/landscapes/ink-*')
  await page.reload()
  await expect(layer).toHaveAttribute('data-art', 'ink')
})

test('missing optional artwork falls back to a playable board', async ({ page, request }) => {
  await page.route('**/assets/landscapes/*', route => route.abort())
  await page.addInitScript(() => localStorage.setItem('open-agricola-action-board', JSON.stringify({ style: 'ink' })))
  const board = await startTable(page, request, 2, false, 1)
  await expect(board.locator('.board-landscape')).toHaveAttribute('data-art', 'meadow')
  await expect(page.locator('[data-landscape-option="meadow"]')).toHaveAttribute('aria-pressed', 'true')
  const forest = board.locator('[data-action-id="forest"]')
  await forest.locator('button').click()
  await expect(forest.locator('.farmer-holder')).toBeVisible()
})

function pictureFrames(calendar: Locator, layer: 'first' | 'last', picture = '.seasons-board__illustration') {
  return calendar.locator(picture + ' canvas:' + layer + '-child').evaluateAll(elements =>
    elements.map(el => {
      const canvas = el as HTMLCanvasElement
      const pixels = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data
      return pixels.reduce((hash, channel) => Math.imul(hash ^ channel, 16777619), 0)
    }))
}

test('season action labels stay legible when only the map fails to load', async ({ page, request }) => {
  await page.route('**/assets/landscapes/valley-almanac.webp', route => route.abort())
  await page.addInitScript(() => localStorage.setItem('open-agricola-action-board', JSON.stringify({ style: 'valley' })))
  await startTable(page, request, 6, false, 11, 'summer')
  const calendar = page.locator('.seasons-board__map')
  const action = calendar.locator('.seasons-board__space-button:enabled')
  await expect(action.locator('.seasons-board__illustration[data-landscape="valley"]')).toBeVisible()
  await expect(calendar.locator('.season-landscape')).toBeHidden()
  await expect(action.locator('.seasons-board__action-header')).toHaveCSS('background-image', /linear-gradient/)
  await expect(action.locator('.seasons-board__action-copy')).toHaveCSS('background-image', /linear-gradient/)
})

test('all four season actions follow the landscape and motion settings without moving the buttons', async ({ page, request }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await startTable(page, request, 6, false, 11, 'summer')
  const calendar = page.locator('.seasons-board__map')
  const buttons = calendar.locator('.seasons-board__space-button')
  const rects = () => buttons.evaluateAll(nodes => nodes.map(el => {
    const button = el as HTMLButtonElement
    return [button.dataset.season, button.offsetLeft, button.offsetTop, button.offsetWidth, button.offsetHeight]
  }))
  await expect(buttons).toHaveCount(4)
  const original = await rects()
  const pictures = calendar.locator('.seasons-board__illustration')
  await expect(calendar.locator('.seasons-board__action-header:visible')).toHaveCount(4)
  await expect(calendar.locator('.seasons-board__action-copy:visible')).toHaveCount(4)
  const painted = new Set<number>()
  const landscapes = new Set<number>()
  const scenery = async (layer: 'first' | 'last') => (await pictureFrames(calendar, layer, '.season-landscape'))[0]
  for (const style of styles) {
    await menu(page).click()
    await page.locator(`[data-landscape-option="${style}"]`).click()
    await menu(page).click()
    await calendar.evaluate(el => el.scrollIntoView({ block: 'center' }))
    await expect(calendar.locator(`.season-landscape[data-art="year"][data-landscape="${style}"]`)).toBeVisible()
    await expect(calendar.locator(`.seasons-board__illustration[data-landscape="${style}"]:visible`)).toHaveCount(4)
    expect(await pictures.evaluateAll(nodes => nodes.every(el =>
      el.getAttribute('data-art') === el.closest('button')?.dataset.season))).toBe(true)
    expect(await rects()).toEqual(original)
    landscapes.add(await scenery('first'))
    for (const pixels of await pictureFrames(calendar, 'first')) painted.add(pixels)
    const disabled = await buttons.evaluateAll(nodes => nodes.map(el => el.matches(':disabled')))
    expect(disabled.filter(Boolean)).toHaveLength(3)
    for (const [i, locked] of disabled.entries()) {
      await expect(pictures.nth(i)).toHaveCSS('filter', locked ? 'grayscale(1)' : 'none')
    }
    const year = await scenery('last')
    const still = await pictureFrames(calendar, 'last')
    await page.waitForTimeout(140)
    expect(await pictureFrames(calendar, 'last')).toEqual(still)
    expect(await scenery('last')).toBe(year)
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await expect.poll(() => scenery('last')).not.toBe(year)
    await expect.poll(async () => (await pictureFrames(calendar, 'last')).map((hash, i) => hash === still[i])).toEqual(disabled)
    await page.waitForTimeout(200)
    const moving = await pictureFrames(calendar, 'last')
    disabled.forEach((locked, i) => {
      if (locked) expect(moving[i]).toBe(still[i])
    })
    await page.emulateMedia({ reducedMotion: 'reduce' })
  }
  expect(painted.size).toBe(12)
  expect(landscapes.size).toBe(3)
})

test('the current season links to readable mobile rules without spending a worker', async ({ page, request }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.setViewportSize({ width: 320, height: 740 })
  await page.addInitScript(() => localStorage.setItem('open-agricola-locale-v2', 'en'))
  await startTable(page, request, 6, false, 11, 'winter')
  await page.evaluate(async () => { await document.fonts.ready })
  const brief = page.locator('.season-brief')
  const map = page.locator('.seasons-board__map')
  const reader = page.locator('.season-reader')
  await expect(brief).toHaveAttribute('data-season-color', 'winter')
  await expect(brief).toContainText('1–11')
  await expect(map.locator('.seasons-board__guide--winter')).toHaveClass(/is-current/)
  await brief.click()
  await expect(page.locator('[data-section-target="seasons"]')).toBeFocused()
  await expect(map).toBeInViewport()
  await expect(reader.locator('[aria-pressed="true"]')).toHaveAttribute('aria-current', 'true')
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 740 })
    await expect(map.locator('.seasons-board__action-header:visible')).toHaveCount(4)
    await expect(map.locator('.seasons-board__action-copy:visible')).toHaveCount(0)
    for (const season of ['spring', 'summer', 'autumn', 'winter']) {
      await reader.locator(`button[data-season-color="${season}"]`).click()
      const title = await map.locator(`[data-season="${season}"] .seasons-board__action-header`).innerText()
      await expect(reader.locator('.season-reader__action > strong')).toHaveText(title)
      await expect(reader.locator(`.seasons-board__action-copy--${season}`)).toBeVisible()
      const issues = await page.locator('.season-brief, .season-reader, .season-reader .seasons-board__action-copy, .seasons-board__action-header')
        .evaluateAll(nodes => nodes.filter(el =>
          parseFloat(getComputedStyle(el).fontSize) < 12 ||
          el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1,
        ).map(el => el.className))
      expect(issues).toEqual([])
    }
  }
  await expect(map.locator('.seasons-board__worker')).toHaveCount(0)
  await expect(map.locator('.seasons-board__space-button.is-current')).toHaveAttribute('data-season', 'winter')
  await page.setViewportSize({ width: 1920, height: 1080 })
  await expect(reader).toHaveCount(0)
  await expect(map.locator('.seasons-board__action-copy:visible')).toHaveCount(4)
})

const forestPixels = (page: Page) => page.locator('.board-landscape canvas').evaluateAll(layers => layers.map(layer => {
  const canvas = layer as HTMLCanvasElement
  const board = canvas.closest('.action-board')!
  const forest = board.querySelector<HTMLElement>('[data-action-id="forest"]')!
  const scale = canvas.width / board.clientWidth
  const data = canvas.getContext('2d')!.getImageData(
    forest.offsetLeft * scale, forest.offsetTop * scale, forest.offsetWidth * scale, forest.offsetHeight * scale,
  ).data
  return data.reduce((hash, channel) => Math.imul(hash ^ channel, 16777619), 0)
}))

test('three-player winter round 8 animates open spaces for the waiting player without enabling actions', async ({ browser, request }) => {
  const pages = await Promise.all([0, 1].map(() => browser.newPage({ reducedMotion: 'no-preference' })))
  const [waiting, acting] = pages
  const session = createWorkSession({
    seed: 6069, options: { playerCount: 3, enableThroughTheSeasons: true },
    configure: state => {
      state.currentPlayerIndex = 1
      state.round = 8
      state.throughTheSeasons = { startSeason: 'spring', currentSeason: 'winter' }
      Object.assign(state.players[1].resources, { wood: 2, food: 6 })
      const occupied = state.actionSpaces.find(space => space.id === 'grain-seeds')!
      occupied.takenBy = [{ playerId: state.players[0].id, workerId: state.players[0].workers[0].id }]
      const shared = state.actionSpaces.find(space => space.id === 'day-laborer')!
      shared.maxOccupancy = 2
      shared.takenBy = [{ playerId: state.players[2].id, workerId: state.players[2].workers[0].id }]
    },
  })
  try {
    for (const [i, page] of pages.entries()) {
      await authenticateRoomClient(page, request, `winter_${crypto.randomUUID().slice(0, 8)}`)
      await page.addInitScript(() => localStorage.setItem('open-agricola-locale-v2', 'zh'))
      await page.goto(`${FRONTEND_URL}/?player=p${i + 1}&transport=ws&room=dev3&devMode=1`)
      await expect(page.locator('.game-layout')).toBeVisible()
    }
    const saved = session.withCtx(() => serializeState(session.state, {}))
    await waiting.locator('.dev-panel input[type=file]').setInputFiles({
      name: 'winter-round-8.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(saved)),
    })
    const [idleBoard, activeBoard] = pages.map(page => page.locator('.action-board--3p'))
    for (const page of pages) {
      await expect(page.locator('.board-landscape')).toHaveAttribute('data-season', 'winter')
      await menu(page).click()
      await page.locator('[data-landscape-option="valley"]').click()
      await expect(motion(page)).toBeChecked()
      await menu(page).click()
      await expect(page.locator('.board-landscape')).toHaveAttribute('data-art', 'valley')
      await page.locator('.board-landscape').scrollIntoViewIfNeeded()
    }
    await expect(waiting.locator('.header-compact .waiting-turn')).toBeVisible()
    await expect(idleBoard.locator('.action-card:enabled')).toHaveCount(0)
    await expect(acting.locator('.header-compact .your-turn')).toBeVisible()
    await expect(activeBoard.locator('[data-action-id="forest"] button')).toBeEnabled()
    await expect(activeBoard.locator('[data-action-id="fishing"] button')).toBeDisabled()
    await expect(activeBoard.locator('[data-action-id="grain-seeds"] button')).toBeDisabled()
    await expect(activeBoard.locator('[data-action-id="day-laborer"] button')).toBeEnabled()
    const spaceIds = (cards: Locator) => cards.evaluateAll(buttons =>
      buttons.map(button => button.closest<HTMLElement>('.action-card-holder')!.dataset.actionId!))
    const closedSpaces = ['grain-seeds', 'fishing', ...session.state.roundActionOrder.slice(session.state.round)]
    const openSpaces = (await spaceIds(idleBoard.locator('.action-card'))).filter(id => !closedSpaces.includes(id))
    const usableSpaces = await spaceIds(activeBoard.locator('.action-card:enabled'))
    expect(openSpaces).toEqual(expect.arrayContaining(usableSpaces))
    expect(openSpaces.length).toBeGreaterThan(usableSpaces.length)
    const moving = await frame(activeBoard)
    await expect.poll(async () => (await frame(activeBoard)) !== moving).toBe(true)
    await waiting.bringToFront()
    await expect(idleBoard.locator('[data-action-id="grain-seeds"] .farmer-holder')).toBeVisible()
    await expect(idleBoard.locator('[data-action-id="day-laborer"] .farmer-holder')).toBeVisible()
    await expect(idleBoard.locator('[data-action-id="fishing"]')).toHaveAttribute('data-fishing', 'frozen')
    const inspect = () => inspectBoard(idleBoard, openSpaces)
    const first = await inspect()
    expect(first.issues).toEqual([])
    await expect.poll(async () => {
      const next = await inspect()
      return { issues: next.issues, mill: next.mill !== first.mill, day: next.day !== first.day }
    }).toEqual({ issues: [], mill: true, day: true })
    await menu(waiting).click()
    await motion(waiting).click()
    await expect(motion(waiting)).not.toBeChecked()
    const paused = await frame(idleBoard)
    await waiting.waitForTimeout(180)
    expect((await frame(idleBoard)) === paused).toBe(true)
    await motion(waiting).click()
    await expect(motion(waiting)).toBeChecked()
    await expect.poll(async () => (await frame(idleBoard)) !== paused).toBe(true)
    await expect(idleBoard.locator('.action-card:enabled')).toHaveCount(0)
    await menu(waiting).click()
    const winter = '.seasons-board__space-button[data-season="winter"]'
    await expect(acting.locator(winter)).toBeEnabled()
    await expect(waiting.locator(winter)).toBeDisabled()
    await waiting.locator(winter).scrollIntoViewIfNeeded()
    const illustration = waiting.locator(winter + ' .seasons-board__illustration')
    await expect(illustration).toHaveAttribute('data-art', 'winter')
    await expect(illustration).toHaveCSS('filter', 'none')
    const winterFrame = () => pictureFrames(waiting.locator(winter), 'last')
    const before = await winterFrame()
    await expect.poll(winterFrame).not.toEqual(before)
  } finally {
    session.dispose()
    await Promise.all(pages.map(page => page.close()))
  }
})

test('stock follows collection and undo on both paused boards and winter fishing opens after round 11', async ({ browser, request }) => {
  const pages = await Promise.all([0, 1].map(() => browser.newPage({ reducedMotion: 'reduce' })))
  try {
    await joinRoomClients(pages, request)
    await menu(pages[1]).click()
    await pages[1].locator('[data-landscape-option="ink"]').click()
    await menu(pages[1]).click()
    const driver = roomDriver(pages)
    const load = async (round: number, wood: number, summer = false) => {
      const fixture = createWorkSession({ seed: 6069, options: { enableThroughTheSeasons: true }, configure: state => {
        state.round = round
        state.throughTheSeasons = { startSeason: 'winter', currentSeason: summer ? 'summer' : 'winter' }
        state.actionSpaces.find(space => space.id === 'forest')!.resources.wood = wood
        state.actionSpaces.find(space => space.id === 'fishing')!.resources.food = 3
      } })
      try {
        await driver.command(0, { type: 'loadGame', state: fixture.withCtx(() => serializeState(fixture.state, {})) })
      } finally { fixture.dispose() }
      await expect(pages[0].locator('.board-landscape[data-art]')).toHaveAttribute('data-season', summer ? 'summer' : 'winter')
      await expect(pages[0].locator('.board-landscape')).toHaveAttribute('data-art', 'meadow')
      await expect(pages[1].locator('.board-landscape')).toHaveAttribute('data-art', 'ink')
    }
    const fishing = pages[0].locator('.action-board [data-action-id="fishing"]')
    const forest = pages[0].locator('.action-board [data-action-id="forest"]')
    const both = () => Promise.all(pages.map(forestPixels))
    await load(11, 1)
    await expect(fishing).toHaveAttribute('data-fishing', 'frozen')
    await expect(fishing.locator('button')).toBeDisabled()
    await expect(fishing.locator('.fishing-thaw')).toContainText('12')
    await expect(fishing.locator('.resource-holder')).toHaveAttribute('data-n', '3')
    const one = await both()
    await load(11, 7)
    const stock = forest.locator('button .action-yield .resource-holder')
    await expect(stock).toHaveAttribute('data-n', '7')
    expect(await stock.evaluate(el => {
      const rate = el.parentElement!.querySelector('.gain-amount')!
      return parseFloat(getComputedStyle(el, '::before').fontSize) > parseFloat(getComputedStyle(rate).fontSize)
    })).toBe(true)
    const seven = await both()
    for (const i of [0, 1]) expect(seven[i]).not.toEqual(one[i])
    await driver.ui(0, () => forest.locator('button').click())
    await expect(forest.locator('.resource-holder')).toHaveCount(0)
    const empty = await both()
    for (const i of [0, 1]) expect([one[i], seven[i]]).not.toContainEqual(empty[i])
    await driver.command(0, { type: 'undoAction' })
    await expect(forest.locator('.resource-holder')).toHaveAttribute('data-n', '7')
    await expect.poll(both).toEqual(seven)

    await load(12, 7)
    await expect(fishing).toHaveAttribute('data-fishing', 'ice-hole')
    await expect(fishing.locator('.fishing-thaw')).toHaveCount(0)
    await expect(pages[0].locator('.season-brief')).not.toContainText('1–11')
    await pages[1].setViewportSize({ width: 390, height: 840 })
    await expect(pages[1].locator('.season-reader')).toContainText('1–11')
    await expect(fishing.locator('button')).toBeEnabled()
    await driver.ui(0, () => fishing.locator('button').click())
    await expect(fishing).toHaveAttribute('data-fishing', 'ice-hole')
    await expect(fishing.locator('.farmer-holder')).toBeVisible()
    await load(9, 3, true)
    await expect(fishing).not.toHaveAttribute('data-fishing')
    await expect(fishing.locator('button')).toBeEnabled()
    const calendar = pages[0].locator('.seasons-board__map')
    await expect(calendar.locator('.seasons-board__token--summer')).toBeVisible()
    const landscape = calendar.locator('.season-landscape[data-art="year"]')
    await landscape.scrollIntoViewIfNeeded()
    const pixels = () => landscape.locator('canvas').last().evaluate(el => (el as HTMLCanvasElement).toDataURL())
    const still = await pixels()
    await pages[0].waitForTimeout(150)
    expect(await pixels() === still).toBe(true)
    await pages[0].emulateMedia({ reducedMotion: 'no-preference' })
    await expect.poll(async () => await pixels() !== still).toBe(true)
  } finally {
    await Promise.all(pages.map(page => page.close()))
  }
})
