import { chromium, type Browser, type Locator, type Page, type WebSocket } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { observeServerEvents } from '../e2e-tests/helpers/server-events'
import type { CommandOutcome } from '../shared/contract/protocol/commands'

type ObsPayload = Record<string, unknown>

type Frame = { roomId: string; version: number; payload: ObsPayload }

type CommandReply = Pick<CommandOutcome, 'ok' | 'error' | 'code'>
type CommandClick = { target: Locator; domHint?: string }
type Channel = { frame: Frame | null; open: Map<string, WebSocket>; replies?: Map<string, CommandReply | null> }
type PlaytestWindow = Window & { __oaPlaytestRequestId?: string }

const observeClickedRequest = () => {
  const observed: PlaytestWindow = window
  let click: Event | undefined
  window.addEventListener('click', event => {
    if (!event.isTrusted) return
    click = event
    delete observed.__oaPlaytestRequestId
  }, true)
  const send = window.WebSocket.prototype.send
  window.WebSocket.prototype.send = function (data) {
    send.call(this, data)
    if (!click || click.eventPhase === Event.NONE || observed.__oaPlaytestRequestId || typeof data !== 'string') return
    try {
      const message: unknown = JSON.parse(data)
      if (message && typeof message === 'object' && 'commandContext' in message && message.commandContext
        && 'requestId' in message && typeof message.requestId === 'string') {
        observed.__oaPlaytestRequestId = message.requestId
      }
    } catch { return }
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const commandReply = (msg: Record<string, unknown>): CommandReply | undefined => {
  let outcome: unknown
  if (msg.type === 'stateUpdate' && typeof msg.roomId === 'string' && typeof msg.version === 'number') {
    outcome = msg.payload
  } else if (msg.type === 'error' && typeof msg.error === 'string') {
    outcome = { ok: false, error: msg.error, code: msg.code }
  } else if (msg.type === 'commandReceipt' && msg.status === 'completed' && isRecord(msg.receipt)) {
    outcome = msg.receipt.outcome
  }
  if (!isRecord(outcome) || typeof outcome.ok !== 'boolean') return
  return {
    ok: outcome.ok,
    error: typeof outcome.error === 'string' ? outcome.error : undefined,
    code: typeof outcome.code === 'string' ? outcome.code : undefined,
  }
}

const parseMessage = (payload: string | Buffer): Record<string, unknown> | null => {
  if (typeof payload !== 'string') return null
  try {
    const msg: unknown = JSON.parse(payload)
    return isRecord(msg) ? msg : null
  } catch {
    return null
  }
}

class PageObserver {
  private readonly channels = new Map<Page, Channel>()
  private readonly retiredRooms = new Set<string>()
  private readonly checks = new Set<() => void>()
  private latestFrame: Frame | null = null

  attach(page: Page): void {
    const channel: Channel = { frame: null, open: new Map() }
    this.channels.set(page, channel)
    const settle = (requestId: string, reply: CommandReply | null) => {
      channel.open.delete(requestId)
      if (channel.replies && !channel.replies.has(requestId)) channel.replies.set(requestId, reply)
    }
    page.on('websocket', (ws) => {
      ws.on('framesent', ({ payload }) => {
        const msg = parseMessage(payload)
        if (!msg || typeof msg.requestId !== 'string' || !msg.commandContext) return
        channel.open.set(msg.requestId, ws)
        this.notify()
      })
      observeServerEvents(ws, msg => {
        if (!isRecord(msg)) return
        if ('requestId' in msg && typeof msg.requestId === 'string' && channel.open.get(msg.requestId) === ws) {
          const reply = commandReply(msg)
          if (reply) settle(msg.requestId, reply)
        }
        if (msg.type === 'stateUpdate' && typeof msg.roomId === 'string' && typeof msg.version === 'number' && isRecord(msg.payload)) {
          const frame = { roomId: msg.roomId, version: msg.version, payload: msg.payload }
          channel.frame = frame
          this.accept(frame)
        }
        this.notify()
      })
      ws.on('close', () => {
        for (const [requestId, socket] of channel.open) if (socket === ws) settle(requestId, null)
        this.notify()
      })
    })
  }

  latest(): ObsPayload | null {
    return this.latestFrame?.payload ?? null
  }

  synced(timeoutMs = 15000): Promise<StateView> {
    return this.until('observer sync', timeoutMs, () => {
      const latest = this.latestFrame
      if (!latest) return undefined
      for (const { frame, open } of this.channels.values()) {
        if (open.size > 0 || frame?.roomId !== latest.roomId || frame.version !== latest.version) return undefined
      }
      return viewFromPayload(latest.payload) ?? undefined
    })
  }

  async clickCommand(page: Page, { target }: CommandClick) {
    const channel = this.channel(page)
    const replies = new Map<string, CommandReply | null>()
    channel.replies = replies
    try {
      await target.click()
      const requestId = await page.evaluate(() => (window as PlaytestWindow).__oaPlaytestRequestId ?? null)
      if (!requestId) return { requestId, response: null }
      const response = await this.until('command response', 8000, () => replies.get(requestId)).catch(() => null)
      return { requestId, response }
    } finally {
      delete channel.replies
    }
  }

  private channel(page: Page): Channel {
    const channel = this.channels.get(page)
    if (!channel) throw new Error('page is not observed')
    return channel
  }

  private accept(frame: Frame): void {
    if (this.retiredRooms.has(frame.roomId)) return
    const current = this.latestFrame
    if (current?.roomId === frame.roomId && frame.version <= current.version) return
    if (current && current.roomId !== frame.roomId) this.retiredRooms.add(current.roomId)
    this.latestFrame = frame
  }

  private notify(): void {
    for (const check of [...this.checks]) check()
  }

  private until<T>(label: string, timeoutMs: number, probe: () => T | undefined): Promise<T> {
    return new Promise((resolve, reject) => {
      const check = (): void => {
        const value = probe()
        if (value === undefined) return
        clearTimeout(timer)
        this.checks.delete(check)
        resolve(value)
      }
      const timer = setTimeout(() => {
        this.checks.delete(check)
        reject(new Error(`${label} timed out after ${timeoutMs} ms`))
      }, timeoutMs)
      this.checks.add(check)
      check()
    })
  }
}

const pendingFromPayload = (p: ObsPayload): Pending | null => {
  const interaction = p.interaction as Record<string, unknown> | undefined
  if (!interaction || interaction.stateId !== 'wait') return null
  const request = interaction.request as Record<string, unknown> | undefined
  const kind = typeof request?.kind === 'string' ? request.kind : 'wait'
  return {
    ...interaction,
    type: kind === 'confirm-player-switch' ? 'confirm-next-player' : kind,
    playerIndex: typeof interaction.playerIndex === 'number' ? interaction.playerIndex : undefined,
  }
}

export type Args = {
  players: number
  room: string
  url: string
  out: string
  seed?: number
  maxSteps: number
  observe: boolean
  moor: boolean
}

export const parseArgs = (argv: string[]): Args => {
  if (argv.includes('--replay')) {
    throw new Error('--replay is not implemented; use trace.json plus snapshots/step-*.json for reproduction')
  }
  const unsupportedBatchFlag = ['--games', '--agents'].find((flag) => argv.includes(flag))
  if (unsupportedBatchFlag) {
    throw new Error(`${unsupportedBatchFlag} is not implemented; run one game per invocation`)
  }
  const get = (name: string, fallback: string): string => {
    const i = argv.indexOf(`--${name}`)
    const value = argv[i + 1]
    return i >= 0 && value && !value.startsWith('--') ? value : fallback
  }
  const seedRaw = get('seed', '')
  const moor = argv.includes('--moor')
  const maxStepsRaw = get('max-steps', '')
  const url = get('url', process.env.FRONTEND_URL ?? '')
  if (!url) {
    throw new Error('--url is required; use the URL printed by ./restart-local.sh or set FRONTEND_URL')
  }
  return {
    players: Number(get('players', '4')),
    room: get('room', 'dev4'),
    url,
    out: get('out', 'artifacts/agent-playtest/play'),
    seed: seedRaw === '' ? undefined : Number(seedRaw),
    maxSteps: Number(maxStepsRaw === '' ? (moor ? '500' : '120') : maxStepsRaw),
    observe: argv.includes('--observe'),
    moor,
  }
}

export const buildPlayerUrl = (args: Args, playerNumber: number): string => {
  const url = new URL(args.url)
  url.searchParams.set('player', `p${playerNumber}`)
  url.searchParams.set('transport', 'ws')
  url.searchParams.set('room', args.room)
  url.searchParams.set('devMode', '1')
  if (args.moor) {
    url.searchParams.set('enableFarmersOfTheMoor', 'true')
    url.searchParams.set('allowIncompleteFarmersOfTheMoorMinorDeal', 'true')
  }
  return url.toString()
}

type Pending = { type: string; playerIndex?: number; [k: string]: unknown }

type StateView = {
  state: Record<string, unknown>
  pending: Pending | null
  round: number
  currentPlayerIndex: number
  gameOver: boolean
  logLen: number
  playerIds: string[]
  occ: Record<string, string[]>
}

type WorkerRef = { playerId?: unknown }

export const actingPlayerIndex = (view: { currentPlayerIndex: number; pending: Pending | null }): number =>
  view.pending?.type !== 'confirm-next-player' && typeof view.pending?.playerIndex === 'number'
    ? view.pending.playerIndex
    : view.currentPlayerIndex

const num = (v: unknown, fallback = -1): number => (typeof v === 'number' ? v : fallback)

const occupationMap = (state: Record<string, unknown>): Record<string, string[]> => {
  const spaces = state.actionSpaces
  const map: Record<string, string[]> = {}
  if (Array.isArray(spaces)) {
    for (const a of spaces as Array<Record<string, unknown>>) {
      const takenBy = a.takenBy
      if (Array.isArray(takenBy) && takenBy.length > 0) {
        map[a.id as string] = takenBy.flatMap((ref: unknown) => {
          if (typeof ref === 'string') return [ref]
          const playerId = (ref as WorkerRef | null)?.playerId
          return typeof playerId === 'string' ? [playerId] : []
        })
      }
    }
  }
  return map
}

export const viewFromPayload = (p: ObsPayload | null): StateView | null => {
  if (!p) return null
  const state = (p.state ?? {}) as Record<string, unknown>
  const players = Array.isArray(state.players) ? (state.players as Array<Record<string, unknown>>) : []
  const log = state.log
  return {
    state,
    pending: pendingFromPayload(p),
    round: num(state.round),
    currentPlayerIndex: num(state.currentPlayerIndex, 0),
    gameOver: state.gameOver === true,
    logLen: Array.isArray(log) ? log.length : 0,
    playerIds: players.map((pl) => pl.id as string),
    occ: occupationMap(state),
  }
}

const brief = (v: StateView) => ({
  round: v.round,
  currentPlayerIndex: v.currentPlayerIndex,
  pending: v.pending?.type ?? null,
  logLen: v.logLen,
  occCount: Object.keys(v.occ).length,
})

const syncPage = (page: Page, view: StateView, timeoutMs = 15000): Promise<boolean> =>
  page
    .waitForFunction(
      (occupied) => {
        const expected = new Set(occupied)
        const holders = [...document.querySelectorAll<HTMLElement>('.action-card-holder[data-action-id]')]
        return holders.length > 0 && holders.every((holder) =>
          (holder.classList.contains('taken') || holder.classList.contains('occupied-available'))
            === expected.has(holder.dataset.actionId ?? ''))
      },
      Object.keys(view.occ),
      { timeout: timeoutMs },
    )
    .then(() => true, () => false)

const offersAction = (page: Page, selector: string, timeoutMs = 5000): Promise<boolean> =>
  page
    .locator(selector)
    .first()
    .waitFor({ state: 'attached', timeout: timeoutMs })
    .then(() => true, () => false)

export const findNewAction = (before: StateView, after: StateView, playerId: string): string | null => {
  for (const [id, takenBy] of Object.entries(after.occ)) {
    const had = before.occ[id]?.includes(playerId) ?? false
    if (!had && takenBy.includes(playerId)) return id
  }
  return null
}

const openPages = async (browser: Browser, args: Args, obs: PageObserver): Promise<Page[]> => {
  const pages: Page[] = []
  for (let k = 1; k <= args.players; k++) {
    const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } })
    const page = await ctx.newPage()
    obs.attach(page)
    if (!args.observe) await page.addInitScript(observeClickedRequest)
    await page.addInitScript(() => {
      window.localStorage.setItem('open-agricola-locale-v2', 'en')
    })
    await page.goto(buildPlayerUrl(args, k), {
      waitUntil: 'domcontentloaded',
    })
    await page.waitForSelector('[data-action-id]', { timeout: 30000 })
    pages.push(page)
  }
  return pages
}

const actionCard = (page: Page, name: string) => page.locator('.action-card', { hasText: name })

const resetNewGame = async (obs: PageObserver, page: Page, seed?: number) => {
  const scoringClose = page.locator('.scoring-overlay button', { hasText: 'Close' }).first()
  if ((await scoringClose.count()) > 0) await scoringClose.click()
  if (seed !== undefined) {
    await page.locator('.dev-panel .seed-input input').fill(String(seed))
  }
  const reset = await obs.clickCommand(page, { target: page.getByRole('button', { name: 'Reset' }) })
  if (!reset.response) throw new Error('reset command got no response')
  if (reset.response.ok) await actionCard(page, 'Farmland').first().waitFor({ state: 'visible', timeout: 15000 })
  return reset
}

export const AVAILABLE_ACTION_SELECTOR = [
  '[data-action-id] button.action-card:not([disabled])',
  '[data-action-id] .player-card:not(.unselectable)',
].join(', ')
export const FARM_SELECT_PREPARE_SELECTORS = [
  '.sow-choice-button:not(.sow-choice-clear):not(.active):not([disabled])',
  '.farm-tile.selectable:not(.selected)',
  '.farm-fence-h.selectable:not(.selected)',
  '.farm-fence-v.selectable:not(.selected)',
].join(', ')

const firstAvailableAction = async (page: Page): Promise<CommandClick | null> => {
  const buttons = page.locator(AVAILABLE_ACTION_SELECTOR)
  if ((await buttons.count()) === 0) return null
  const btn = buttons.first()
  const actionId = await btn.evaluate(
    (el) => el.closest('[data-action-id]')?.getAttribute('data-action-id') ?? null,
  )
  return { target: btn, domHint: actionId ?? 'unknown' }
}

const prepareFarmSelection = async (page: Page): Promise<void> => {
  const target = page.locator(FARM_SELECT_PREPARE_SELECTORS).first()
  if ((await target.count()) > 0) await target.click()
}

const moorSpecialActions = (labels: readonly string[]): string =>
  labels.map((label) => `.special-action-card__image-action[aria-label="${label}"]:not([disabled])`).join(', ')
const MOOR_IMMEDIATE_SELECTOR = moorSpecialActions(['Hiring Fair', 'Horse Market', 'Black Market', 'Illicit Work'])
const MOOR_TERRAIN_SELECTOR = moorSpecialActions(['Cut Peat', 'Fell Trees', 'Slash and Burn'])

const moorSpecialAction = async (page: Page): Promise<CommandClick | null> => {
  const immediate = page.locator(MOOR_IMMEDIATE_SELECTOR).first()
  if ((await immediate.count()) > 0) {
    const label = await immediate.getAttribute('aria-label')
    return { target: immediate, domHint: label ? `moor:${label}` : 'moor:special-action' }
  }

  const terrain = page.locator(MOOR_TERRAIN_SELECTOR).first()
  if ((await terrain.count()) === 0) return null
  const label = await terrain.getAttribute('aria-label')
  await terrain.click()
  const tile = page.locator('.farm-tile.selectable').first()
  try {
    await tile.waitFor({ state: 'visible', timeout: 2000 })
  } catch {
    return null
  }
  return { target: tile, domHint: label ? `moor:${label}` : 'moor:terrain' }
}

const interactionPrimary = async (page: Page): Promise<CommandClick | null> => {
  const confirm = page.locator('.interaction-actions button:not([disabled])', { hasText: /confirm/i }).first()
  const btn = (await confirm.count()) > 0
    ? confirm
    : page
      .locator(
        '.interaction-actions button:not([disabled]), .interaction-bar__body button:not([disabled])',
      )
      .first()
  try {
    await btn.waitFor({ state: 'visible', timeout: 5000 })
  } catch {
    return null
  }
  return { target: btn }
}

const runPlay = async (browser: Browser, args: Args, outDir: string): Promise<void> => {
  const snapDir = join(outDir, 'snapshots')
  mkdirSync(snapDir, { recursive: true })

  const obs = new PageObserver()
  const pages = await openPages(browser, args, obs)
  const start = await obs.synced()
  const resetPage = pages[actingPlayerIndex(start)] ?? pages[0]
  const reset = await resetNewGame(obs, resetPage, args.seed)

  const trace: unknown[] = []
  let step = 0
  let noProgress = 0
  let stopReason = 'maxSteps'

  while (step < args.maxSteps) {
    const before = await obs.synced().catch(() => null)
    if (!before) {
      stopReason = 'sync-timeout'
      break
    }
    if (before.gameOver) {
      stopReason = 'gameOver'
      break
    }
    const activeIdx = actingPlayerIndex(before)
    const page = pages[activeIdx]
    if (!page) {
      stopReason = `no-page-for-index-${activeIdx}`
      break
    }
    const playerId = before.playerIds[activeIdx] ?? `p${activeIdx + 1}`
    let intentKind: string
    let click: CommandClick | null = null
    if (before.pending?.type === 'confirm-next-player') {
      intentKind = 'confirm-next-player'
      click = await interactionPrimary(page)
      if (!click) {
        stopReason = `confirm-button-missing@p${activeIdx + 1}`
        writeFileSync(join(snapDir, `step-${step}-stuck.json`), JSON.stringify(before.state))
        break
      }
    } else if (before.pending) {
      intentKind = `pending:${before.pending.type}`
      if (before.pending.type === 'farm-select') await prepareFarmSelection(page)
      click = await interactionPrimary(page)
      if (!click) {
        stopReason = `pending:${before.pending.type}@p${activeIdx + 1}`
        writeFileSync(join(snapDir, `step-${step}-pending.json`), JSON.stringify(before, null, 2))
        break
      }
    } else {
      intentKind = 'take-action'
      if (!(await syncPage(page, before))) {
        stopReason = `page-out-of-sync@p${activeIdx + 1}`
        break
      }
      const offered = args.moor
        ? [AVAILABLE_ACTION_SELECTOR, MOOR_IMMEDIATE_SELECTOR, MOOR_TERRAIN_SELECTOR].join(', ')
        : AVAILABLE_ACTION_SELECTOR
      if (await offersAction(page, offered)) {
        click = (args.moor ? await moorSpecialAction(page) : null) ?? await firstAvailableAction(page)
      }
      if (!click) {
        stopReason = `no-available-action@p${activeIdx + 1}`
        break
      }
    }

    const domHint = click.domHint ?? null
    const { requestId, response } = await obs.clickCommand(page, click)
    const progressed = response !== null
    const unanswered = requestId !== null && !progressed
    const after = unanswered ? null : await obs.synced().catch(() => null)
    step++
    const actionId =
      intentKind === 'take-action' && after ? findNewAction(before, after, playerId) ?? domHint : domHint
    trace.push({
      step,
      round: before.round,
      activePlayer: playerId,
      before: brief(before),
      intent: { kind: intentKind, actionId, domHint },
      requestId,
      response,
      progressed,
      after: after ? brief(after) : null,
    })
    if (after) writeFileSync(join(snapDir, `step-${step}.json`), JSON.stringify(after.state))

    if (unanswered) {
      stopReason = 'command-unanswered'
      break
    }
    if (!progressed) {
      noProgress++
      if (noProgress >= 3) {
        stopReason = 'stuck-no-progress'
        break
      }
    } else {
      noProgress = 0
    }
  }

  const final = viewFromPayload(obs.latest())
  writeFileSync(join(outDir, 'trace.json'), JSON.stringify(trace, null, 2))
  writeFileSync(
    join(outDir, 'summary.json'),
    JSON.stringify(
      { args, reset, steps: step, stopReason, finalRound: final?.round, gameOver: final?.gameOver },
      null,
      2,
    ),
  )
  console.log(`[play] steps=${step} stopReason=${stopReason} finalRound=${final?.round}`)
}

const runObserve = async (args: Args, outDir: string): Promise<void> => {
  const browser = await chromium.launch()
  const obs = new PageObserver()
  const pages = await openPages(browser, args, obs)
  const v = await obs.synced()
  console.log('[observe]', JSON.stringify(brief(v)))
  writeFileSync(join(outDir, 'observe.json'), JSON.stringify(obs.latest(), null, 2))
  for (const page of pages) await page.context().close()
  await browser.close()
}

const main = async (): Promise<void> => {
  const args = parseArgs(process.argv.slice(2))
  const outDir = resolve(args.out)
  mkdirSync(outDir, { recursive: true })

  if (args.observe) {
    await runObserve(args, outDir)
    console.log(`[done] output: ${outDir}`)
    return
  }

  const browser = await chromium.launch()
  try {
    await runPlay(browser, args, outDir)
  } finally {
    await browser.close()
  }
  console.log(`[done] output: ${outDir}`)
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((err) => {
    console.error(err)
    process.exit(1)
  })
}
