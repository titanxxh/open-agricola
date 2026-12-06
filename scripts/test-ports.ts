import { createServer } from 'node:net'

const FIRST_PORT = 20_000
const LAST_PORT = 32_767

export function testPortRange(env: NodeJS.ProcessEnv = process.env): [number, number] {
  const value = env.TEST_PORT_RANGE
  if (!value) return [FIRST_PORT, LAST_PORT]
  const match = /^(\d+)-(\d+)$/.exec(value)
  const first = Number(match?.[1]), last = Number(match?.[2])
  if (!match || first < FIRST_PORT || last > LAST_PORT || last - first < 63) throw new Error(`TEST_PORT_RANGE must be first-last within ${FIRST_PORT}-${LAST_PORT}, at least 64 ports`)
  return [first, last]
}

const canBind = (port: number) => new Promise<boolean>(resolve => {
  const server = createServer()
  server.once('error', () => resolve(false))
  server.listen(port, '127.0.0.1', () => server.close(() => resolve(true)))
})

export async function allocateTestPort({ span = 1, taken = [] }: { span?: number; taken?: Iterable<number> } = {}): Promise<number> {
  const excluded = new Set(taken)
  const [low, high] = testPortRange()
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const first = low + Math.floor(Math.random() * (high - low + 2 - span))
    const ports = Array.from({ length: span }, (_, offset) => first + offset)
    if (ports.some(port => excluded.has(port))) continue
    if ((await Promise.all(ports.map(canBind))).every(Boolean)) return first
  }
  throw new Error(`No free test port range between ${low} and ${high}`)
}
