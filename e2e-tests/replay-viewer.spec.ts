// @covers replay-viewer/src/
import { browserRequestHeaders } from './fixtures'
import { contrastRatio } from './helpers/contrast'
import AxeBuilder from '@axe-core/playwright'
import { expect, test, type APIRequestContext, type FrameLocator, type Page } from '@playwright/test'

const backend = process.env.BACKEND_URL ?? 'http://localhost:5175'

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (window.top === window) localStorage.setItem('open-agricola-locale-v2', 'en')
  })
})

const createReplay = async (request: APIRequestContext, replay = 'ready') => {
  const response = await request.post(`${backend}/api/test/replays/completed?replay=${replay}`, { headers: browserRequestHeaders() })
  expect(response.status()).toBe(201)
  return await response.json() as {
    roomId: string
    firstStepHash: string
  }
}

async function expectReadableHeadings(replay: FrameLocator) {
  for (const selector of [
    '.actions > h2',
    '.major-supply-toggle',
    '.farm-header h2',
    '.played-cards > h3',
    '.hand-cards > h3',
    '.replay-header h1',
    '.replay-timeline .is-current strong',
  ]) {
    const heading = replay.locator(selector)
    await expect(heading).toBeVisible()
    const { foreground, background } = await heading.evaluate(el => {
      const composite = document.createElement('canvas').getContext('2d')!
      composite.globalCompositeOperation = 'destination-over'
      for (let layer: Element | null = el; layer; layer = layer.parentElement) {
        composite.fillStyle = getComputedStyle(layer).backgroundColor
        composite.fillRect(0, 0, 1, 1)
      }
      const rgb = composite.getImageData(0, 0, 1, 1).data.slice(0, 3)
      return { foreground: getComputedStyle(el).color, background: `rgb(${rgb.join(', ')})` }
    })
    expect.soft(contrastRatio(foreground, background), selector).toBeGreaterThanOrEqual(4.5)
  }
}

for (const recordReplay of [true, false]) {
  test(`completed results localize generated names and preserve account names (replay=${recordReplay})`, async ({ page, request }) => {
    const response = await request.post(`${backend}/api/test/replays/completed?defaultNames=1&replay=${recordReplay ? 'ready' : 'none'}`, { headers: browserRequestHeaders() })
    expect(response.status()).toBe(201)
    const { roomId } = await response.json() as { roomId: string }
    await page.goto(`/?room=${roomId}`, { waitUntil: 'domcontentloaded' })
    const results = page.locator(recordReplay ? '.replay-results li' : '.ws-status-card li')
    await expect(results.nth(0)).toContainText('Player 2')
    await expect(results.nth(1)).toContainText('Player 2')
    if (!recordReplay) {
      await expect(page.locator('iframe')).toHaveCount(0)
      return
    }
    await page.getByRole('button', { name: /Player 2/ }).nth(1).click()
    const replay = page.frameLocator('iframe')
    await expect(replay.locator('.replay-header select option[value="p1"]')).toHaveText('Player 2')
    await expect(replay.locator('.replay-header select option[value="p2"]')).toHaveText('Player 2')
    await replay.locator('button[data-player="p2"]').click()
    await expect(replay.locator('button[data-player="p2"]')).toContainText('Player 2')
  })
}

test('anonymous completed replay supports perspectives, playback, layout, and anchors', async ({
  page,
  request,
}) => {
  const fixture = await createReplay(request)
  await page.goto(`/?room=${fixture.roomId}`)

  await expect(page.locator('iframe')).toHaveCount(0)
  const alicePerspective = page.getByRole('button', { name: /Alice/ })
  await expect(alicePerspective).toBeVisible()
  await expect(page.getByRole('link', { name: 'Back to Lobby' }))
    .toContainText('Open Agricola')
  const accessibility = await new AxeBuilder({ page })
    .include('.replay-shell--chooser')
    .analyze()
  expect(accessibility.violations).toEqual([])
  await alicePerspective.click()

  const replay = page.frameLocator('iframe')
  await expect(replay.locator('.replay-app')).toBeVisible()
  const majorSupply = replay.locator('.major-improvements')
  await expect(majorSupply).toBeVisible()
  await expectReadableHeadings(replay)
  await majorSupply.locator('h2').click()
  await expect(majorSupply.locator('[data-card-anchor="Major_Well"]')).toBeVisible()
  await expect.poll(() => new URL(page.url()).searchParams.get('layout')).toBe('timeline')
  await expect.poll(() => new URL(page.url()).searchParams.get('frame')).toMatch(/^[a-f0-9]{64}$/)
  await expect(replay.locator('[data-hand-anchor="p1"] .player-card-inner')).toHaveCount(14)
  await expect(replay.locator('[data-hand-anchor="p1"] .card-title').first()).not.toHaveText('')
  const cardFrameImage = await replay.locator('.card-frame').first().evaluate(
    (element) => getComputedStyle(element).backgroundImage,
  )
  expect(cardFrameImage).toContain('https://titanxxh.github.io/open-agricola-assets/')
  expect(cardFrameImage).not.toContain('raw.githubusercontent.com')
  expect(cardFrameImage).not.toContain('/replay-viewers/')

  await replay.locator('button[data-player="p2"]').click()
  await expect(replay.locator('[data-hand-anchor="p2"]')).toHaveCount(0)
  await replay.locator('.replay-header select').selectOption('open')
  await replay.locator('button[data-player="p2"]').click()
  await expect(replay.locator('[data-hand-anchor="p2"] .player-card-inner')).toHaveCount(14)

  await replay.locator('.replay-play').click()
  await expect(replay.locator('.replay-transport output')).toContainText('2 / 2', { timeout: 5000 })
  await expect(replay.getByText('Scoring Pad')).toBeVisible()
  await replay.getByRole('button', { name: 'Close' }).click()
  await expect.poll(() => new URL(page.url()).searchParams.get('step')).toBe('2')
  await replay.locator('.replay-timeline button').first().click()
  await expect(replay.locator('.replay-transport output')).toContainText('0 / 2')

  await replay.locator('.replay-transport button').nth(2).click()
  await expect(replay.locator('.replay-transport output')).toContainText('1 / 2')
  await expect.poll(() => new URL(page.url()).searchParams.get('step')).toBe('1')
  await expect.poll(() => new URL(page.url()).searchParams.get('frame')).toMatch(/^[a-f0-9]{64}$/)
  await replay.locator('.replay-header select').selectOption('p2')
  await expect(replay.getByText('Hidden for this perspective')).toBeVisible()

  await replay.locator('.replay-layout-toggle').click()
  await expect.poll(() => new URL(page.url()).searchParams.get('layout')).toBe('board')
  expect(new URL(
    await page.getByRole('link', { name: 'Back to Lobby' }).getAttribute('href') ?? '',
    page.url(),
  ).search).toBe('')

  await page.goto(
    `/?room=${fixture.roomId}&step=0&frame=${fixture.firstStepHash}`,
  )
  await expect(page.getByRole('button', { name: /Alice/ })).toBeVisible()
  await page.goto(
    `/?room=${fixture.roomId}&step=0&frame=${'0'.repeat(64)}`,
  )
  await expect(page.getByRole('alert')).toHaveText('This link does not match the replay.')
  await expect(page.locator('iframe')).toHaveCount(0)
  await page.getByRole('link', { name: 'Back to Lobby' }).click()
  await expect(page.locator('#username')).toBeVisible()
  expect(new URL(page.url()).searchParams.has('context')).toBe(false)
})

const replayRequests = (page: Page) => {
  const paths: string[] = []
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname
    if (path.includes('/api/v1/replays/')) paths.push(path.replace(/^.*\/api\/v1\/replays\/[^/]+/, ''))
  })
  return paths
}

test('a package replay plays, jumps and shares links without the v1 interface @webkit', async ({ page, request }) => {
  const { roomId, firstStepHash } = await createReplay(request)
  const paths = replayRequests(page)
  await page.goto(`/?room=${roomId}&perspective=p1&layout=timeline&step=0&frame=${firstStepHash}`)
  const replay = page.frameLocator('iframe')
  const position = replay.locator('.replay-transport output')
  await expect(replay.locator('[data-hand-anchor="p1"] .player-card-inner')).toHaveCount(14)
  await expect(replay.locator('button[data-player="p2"]')).toContainText('Bob')

  await replay.getByRole('button', { name: 'Next' }).click()
  await expect(position).toHaveText('1 / 2')
  await replay.getByRole('button', { name: 'Previous' }).click()
  await expect(position).toHaveText('0 / 2')
  await replay.getByRole('slider', { name: 'Step' }).fill('1')
  await expect(position).toHaveText('1 / 2')
  await replay.locator('.replay-header select').selectOption('p2')
  await replay.locator('button[data-player="p1"]').click()
  await expect(replay.locator('[data-hand-anchor="p1"]')).toHaveCount(0)
  await replay.locator('.replay-header select').selectOption('open')
  await replay.locator('button[data-player="p1"]').click()
  await expect(replay.locator('[data-hand-anchor="p1"] .player-card-inner')).toHaveCount(14)
  await expect.poll(() => new URL(page.url()).searchParams.get('step')).toBe('1')
  const shared = page.url()
  await replay.locator('.replay-play').click()
  await expect(position).toHaveText('2 / 2')
  await expect(replay.getByText('Scoring Pad')).toBeVisible()

  await page.goto('about:blank')
  await page.goto(shared)
  await expect(position).toHaveText('1 / 2')
  expect(new Set(paths.map((path) => path.replace(/[a-f0-9]{64}$/, ':hash'))))
    .toEqual(new Set(['/package/manifest', '/package/segments/0/:hash']))

  await page.goto(`/?room=${roomId}&step=1&frame=${firstStepHash}`)
  await expect(page.getByRole('alert')).toHaveText('This link does not match the replay.')
  expect(paths.some((path) => path.includes('/anchors/'))).toBe(false)
})

test('a replay that is still prepared opens by itself @webkit', async ({ page, request }) => {
  const [preparing, ready] = [await createReplay(request, 'preparing'), await createReplay(request)]
  const manifestPath = (roomId: string) => `/api/v1/replays/${roomId}/package/manifest`
  let finished = false
  await page.route(`**${manifestPath(ready.roomId)}`, async (route) => {
    if (finished) return route.fallback()
    const response = await route.fetch({ url: `${backend}${manifestPath(preparing.roomId)}` })
    expect(response.status()).toBe(503)
    expect(response.headers()['retry-after']).toBe('10')
    await route.fulfill({ response, headers: { ...response.headers(), 'retry-after': '1' } })
  })
  await page.goto(`/?room=${ready.roomId}`)
  await expect(page.getByRole('status')).toHaveText('The replay is being prepared. It will open here when it is ready.')
  await expect(page.locator('.replay-results li')).toHaveCount(2)
  finished = true
  await page.getByRole('button', { name: /Alice/ }).click()
  await expect(page.frameLocator('iframe').locator('.replay-transport output')).toHaveText('0 / 2')
})

test('a replay whose package failed is unavailable @webkit', async ({ page, request }) => {
  const { roomId } = await createReplay(request, 'failed')
  await page.goto(`/?room=${roomId}`)
  await expect(page.getByRole('alert')).toHaveText('This replay is unavailable.')
  await expect(page.locator('.replay-results li')).toHaveCount(2)
  await expect(page.locator('iframe')).toHaveCount(0)
})

test('playback, the timeline and links skip a damaged step @webkit', async ({ page, request }) => {
  const { roomId } = await createReplay(request, 'damaged')
  const manifest = await (await request.get(`${backend}/api/v1/replays/${roomId}/package/manifest`)).json() as
    { steps: Array<{ stepNo: number; frameHash: string }>; unavailable: unknown[] }
  expect(manifest.unavailable).toEqual([{ firstStepNo: 1, lastStepNo: 1, reason: 'damaged' }])
  await page.goto(`/?room=${roomId}&perspective=open&layout=timeline`)
  const replay = page.frameLocator('iframe')
  const position = replay.locator('.replay-transport output')
  await expect(position).toHaveText('0 / 2')
  await expect(replay.locator('.replay-warning')).toContainText('1–1')
  await replay.getByRole('button', { name: 'Next' }).click()
  await expect(position).toHaveText('2 / 2')
  await replay.getByRole('button', { name: 'Close' }).click()
  await replay.getByRole('button', { name: 'Previous' }).click()
  await expect(position).toHaveText('0 / 2')
  await replay.locator('.replay-timeline button').nth(1).click()
  await expect(position).toHaveText('2 / 2')

  const damaged = manifest.steps.find((step) => step.stepNo === 1)!
  await page.goto('about:blank')
  await page.goto(`/?room=${roomId}&perspective=open&layout=board&step=1&frame=${damaged.frameHash}`)
  await expect(position).toHaveText('2 / 2')
  await expect.poll(() => new URL(page.url()).searchParams.get('step')).toBe('2')
})

test('playback reads the next segment early and fast scrubbing stays quiet @webkit', async ({ page, request }) => {
  const { roomId } = await createReplay(request, 'damaged')
  const paths = replayRequests(page)
  const segments = () => paths.flatMap((path) => /^\/package\/segments\/(\d+)\//.exec(path)?.[1] ?? [])
  await page.goto(`/?room=${roomId}&perspective=p1&layout=board`)
  const replay = page.frameLocator('iframe')
  const position = replay.locator('.replay-transport output')
  await expect(replay.locator('[data-hand-anchor="p1"]')).toBeVisible()
  expect(segments()).toEqual(['0'])

  const askedAtStep = page.waitForRequest((asked) => asked.url().includes('/package/segments/1/'))
    .then(() => new URL(page.url()).searchParams.get('step'))
  await replay.locator('.replay-play').click()
  expect(await askedAtStep).toBe('0')
  await expect(position).toHaveText('2 / 2')
  expect(segments()).toEqual(['0', '1'])
  await replay.getByRole('button', { name: 'Close' }).click()

  await replay.getByRole('slider', { name: 'Step' }).evaluate(async (slider: HTMLInputElement) => {
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
    for (let move = 0; move < 40; move += 1) {
      setValue.call(slider, String(move % 2))
      slider.dispatchEvent(new Event('input', { bubbles: true }))
      await new Promise((resolve) => setTimeout(resolve, 10))
    }
    setValue.call(slider, '0')
    slider.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await expect(position).toHaveText('0 / 2')
  await expect(replay.locator('[data-hand-anchor="p1"]')).toBeVisible()
  expect(segments().length).toBeLessThanOrEqual(3)
})

test('a game without a package keeps the v1 interface and its locked viewer @webkit', async ({ page, request }) => {
  const { roomId, firstStepHash } = await createReplay(request, 'v1')
  await page.route('**/replay-viewers/*/assets/*.js', (route) => route.fulfill({
    contentType: 'text/javascript',
    headers: { 'Access-Control-Allow-Origin': '*', 'Cross-Origin-Resource-Policy': 'cross-origin' },
    body: `
      const query = new URLSearchParams(location.search)
      const base = query.get('api') + '/api/v1/replays/' + query.get('room')
      const output = document.body.appendChild(document.createElement('output'))
      const read = async path => await (await fetch(base + path)).json()
      const manifest = await read('/manifest')
      const segment = await read('/segments/' + manifest.segments[0].checkpointStepNo)
      output.textContent = segment.steps.map(step => step.stepNo).join() + ' ' + segment.steps[0].frame.players[0].name
    `,
  }))
  const paths = replayRequests(page)
  await page.goto(`/?room=${roomId}&step=0&frame=${firstStepHash}`)
  await page.getByRole('button', { name: /Alice/ }).click()
  await expect(page.frameLocator('iframe').locator('output')).toHaveText('0,1,2 Alice')
  expect(new Set(paths)).toEqual(new Set(['/manifest', '/anchors/0', '/segments/0']))

  await page.goto(`/?room=${roomId}&step=0&frame=${'0'.repeat(64)}`)
  await expect(page.getByRole('alert')).toHaveText('This link does not match the replay.')
})

test('mobile replay defaults to board first and preserves an explicit toggle', async ({
  page,
  request,
}) => {
  const fixture = await createReplay(request)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(`/?room=${fixture.roomId}`)
  await expect(page.getByRole('link', { name: 'Back to Lobby' })).toBeVisible()
  await expect.poll(() => page.evaluate(() => (
    document.documentElement.scrollWidth <= document.documentElement.clientWidth
  ))).toBe(true)
  await page.getByRole('button', { name: /Alice/ }).click()

  const replay = page.frameLocator('iframe')
  await expect(replay.locator('.replay-app--board')).toBeVisible()
  const navigationBox = await page.locator('.replay-shell-nav').boundingBox()
  const frameBox = await page.locator('iframe').boundingBox()
  expect(navigationBox).not.toBeNull()
  expect(frameBox).not.toBeNull()
  expect(navigationBox!.y + navigationBox!.height).toBeLessThanOrEqual(frameBox!.y)
  await expect.poll(() => new URL(page.url()).searchParams.get('layout')).toBe('board')
  await replay.locator('.replay-layout-toggle').click()
  await expect(replay.locator('.replay-app--timeline')).toBeVisible()
  await expect.poll(() => new URL(page.url()).searchParams.get('layout')).toBe('timeline')
})

for (const width of [320, 390, 800, 1280]) {
  test(`replay controls stay readable at ${width}px @webkit`, async ({ page, request }) => {
    const fixture = await createReplay(request)
    await page.setViewportSize({ width, height: 664 })
    await page.goto(`/?room=${fixture.roomId}&perspective=open&step=0&frame=${fixture.firstStepHash}`)
    const replay = page.frameLocator('iframe')
    const select = replay.locator('.replay-header select')
    await expect(select).toBeVisible()
    expect(await select.evaluate(element => getComputedStyle(element).appearance)).toBe('none')
    const trigger = page.locator('.replay-shell--viewer > .bug-report-trigger')
    await expect(trigger).toBeVisible()
    for (const scroll of [0, 1000]) {
      await page.evaluate(top => window.scrollTo(0, top), scroll)
      const button = (await trigger.boundingBox())!
      const bar = (await replay.locator('.replay-transport').boundingBox())!
      expect(button.y + button.height).toBeLessThanOrEqual(bar.y)
    }
  })
}

for (const requestedLocale of [null, 'unknown-language']) {
  test(`replay uses the package default when locale is ${requestedLocale ?? 'absent'}`, async ({ page, request }) => {
    const fixture = await createReplay(request)
    await page.route('**/i18n/manifest.json', async route => {
      const response = await route.fetch()
      const manifest = await response.json()
      await route.fulfill({ response, json: { ...manifest, defaultLocale: 'en' } })
    })
    await page.goto(`/?room=${fixture.roomId}`)
    await page.getByRole('button', { name: /Alice/ }).click()
    const iframe = page.locator('iframe')
    await expect(iframe).toHaveAttribute('src', /replay-viewers/)
    const url = new URL(await iframe.getAttribute('src') ?? '', page.url())
    if (requestedLocale) url.searchParams.set('locale', requestedLocale)
    else url.searchParams.delete('locale')
    await page.goto(url.href)
    await expect(page.locator('.replay-kicker')).toHaveText('Game Archive')
    await page.setViewportSize({ width: 390, height: 844 })
    await expect(page.getByRole('button', { name: /^Switch player view:/ })).toBeVisible()
    await expect(page.locator('.replay-app')).not.toContainText('ui.copy.')
  })
}
