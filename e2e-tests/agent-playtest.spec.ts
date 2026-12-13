// @covers scripts/agent-playtest.ts
import { expect, test } from '@playwright/test'
import { execFile } from 'node:child_process'
import { once } from 'node:events'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { WebSocketServer } from 'ws'

type Scenario = 'disconnect' | 'timeout' | 'replies' | 'no-send'

async function play(scenario: Scenario, out: string, steps: number) {
  const html = `<button id="reset">Reset</button><div class="action-card-holder" data-action-id="forest">
    <button class="action-card" id="action">Farmland</button></div>
    <script>
      let socket, step = 0
      function connect() {
        socket = new WebSocket('ws://' + location.host)
        socket.onclose = connect
      }
      connect()
      function send(type, requestId) {
        socket.send(JSON.stringify({ type, requestId, spaceId: 'forest',
          commandContext: { scopeId: 'scope', commandId: requestId, roomId: 'dev4', expectedVersion: 1 } }))
      }
      document.querySelector('#reset').onclick = () => send('newGame', 'reset')
      const action = document.querySelector('#action')
      const afterClick = new MessageChannel()
      afterClick.port1.onmessage = event => {
        if (socket.readyState === WebSocket.OPEN) send('action', 'after-' + event.data)
      }
      action.onpointerdown = () => send('action', 'before-' + (step + 1))
      action.onclick = () => {
        step++
        if (${JSON.stringify(scenario)} !== 'no-send') send('action', 'click-' + step)
        afterClick.port2.postMessage(step)
      }
    </script>`
  const server = createServer((_, response) => response.writeHead(200, { 'Content-Type': 'text/html' }).end(html))
  const sockets = new WebSocketServer({ server })
  const clicked: string[] = []
  sockets.on('connection', socket => {
    const send = (event: object) => socket.send(JSON.stringify(event))
    let version = 1
    const snapshot = (requestId?: string, error?: string) => send({
      type: 'stateUpdate', roomId: 'dev4', version, sync: 'snapshot', cause: requestId ? 'action' : 'reconnect',
      requestId, payload: { state: { round: version, log: [{ key: 'log.gameStart' }] }, historyWindow: { branchId: 'main' }, ok: !error, error },
    })
    snapshot()
    socket.on('message', raw => {
      const { requestId } = JSON.parse(raw.toString()) as { requestId: string }
      if (!requestId.startsWith('click-')) { snapshot(requestId); return }
      clicked.push(requestId)
      if (scenario === 'disconnect') { socket.close(); return }
      snapshot()
      snapshot('another-request')
      const identity = { commandId: requestId, scopeId: 'scope' }
      if (scenario === 'timeout') {
        send({ type: 'commandReceipt', status: 'pending', requestId, identity })
      } else if (requestId === 'click-1') {
        snapshot(requestId, 'space occupied')
      } else if (requestId === 'click-2') {
        send({ type: 'error', requestId, error: 'stale input', code: 'command_input_stale' })
      } else if (requestId === 'click-5') {
        const baseVersion = version++
        send({
          type: 'stateUpdate', roomId: 'dev4', version, baseVersion, branchId: 'main', sync: 'history-reference',
          cause: 'action', requestId, payload: { state: { round: 2 }, ok: true },
        })
      } else {
        const outcome = requestId === 'click-3' ? { ok: false, error: 'rejected' } : { ok: true }
        send({ type: 'commandReceipt', status: 'completed', requestId, receipt: { ...identity, outcome } })
        snapshot(requestId)
      }
    })
  })
  try {
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('Expected TCP listener')
    await promisify(execFile)(process.execPath, ['--import', 'tsx', 'scripts/agent-playtest.ts',
      '--url', `http://127.0.0.1:${address.port}`, '--players', '1', '--max-steps', String(steps), '--out', out])
    return {
      clicked,
      trace: JSON.parse(await readFile(join(out, 'trace.json'), 'utf8')),
      summary: JSON.parse(await readFile(join(out, 'summary.json'), 'utf8')),
    }
  } finally {
    for (const socket of sockets.clients) socket.terminate()
    await new Promise<void>(resolve => sockets.close(() => resolve()))
    await new Promise<void>(resolve => server.close(() => resolve()))
  }
}

for (const scenario of ['disconnect', 'timeout'] as const) {
  test(`playtest stops after ${scenario} without a matching command response`, async () => {
    const { clicked, trace, summary } = await play(scenario, test.info().outputPath('play'), 2)
    expect(clicked).toEqual(['click-1'])
    expect(trace).toMatchObject([{ requestId: 'click-1', progressed: false, response: null }])
    expect(summary.stopReason).toBe('command-unanswered')
  })
}

test('playtest retains same-version rejections and the next confirmed command', async () => {
  const { trace, summary } = await play('replies', test.info().outputPath('play'), 5)
  expect(trace).toMatchObject([
    { requestId: 'click-1', progressed: true, response: { ok: false, error: 'space occupied' } },
    { requestId: 'click-2', progressed: true, response: { ok: false, error: 'stale input', code: 'command_input_stale' } },
    { requestId: 'click-3', progressed: true, response: { ok: false, error: 'rejected' } },
    { requestId: 'click-4', progressed: true, response: { ok: true } },
    { requestId: 'click-5', progressed: true, response: { ok: true }, after: { round: 2, logLen: 1 } },
  ])
  expect(summary.reset).toMatchObject({ requestId: 'reset', response: { ok: true } })
})

test('requests around a click cannot confirm a click that sent nothing', async () => {
  const { trace } = await play('no-send', test.info().outputPath('play'), 1)
  expect(trace).toMatchObject([{ requestId: null, progressed: false, response: null }])
})
