import { handleLocalSandboxRequest, LocalSandboxCore } from '../worker-core.ts'
import type { LocalSandboxRequest, LocalSandboxResponse } from '../protocol.ts'
import type { WorkerLike } from '../local-transport.ts'

/**
 * In-process stand-in for the module worker: drives a real LocalSandboxCore
 * through the same handleLocalSandboxRequest used by worker.ts. `swallow`
 * simulates runaway card code — the request never gets an answer.
 */
export class FakeWorker implements WorkerLike {
  onmessage: ((event: { data: LocalSandboxResponse }) => void) | null = null
  onerror: ((event: unknown) => void) | null = null
  terminated = false
  loaded?: Promise<void>
  private readonly core = new LocalSandboxCore()
  private readonly swallow: (request: LocalSandboxRequest) => boolean

  constructor(
    swallow: (request: LocalSandboxRequest) => boolean = () => false,
    opts: { failOnStart?: boolean; loaded?: Promise<void> } = {},
  ) {
    this.swallow = swallow
    this.loaded = opts.loaded
    if (opts.failOnStart) {
      queueMicrotask(() => this.onerror?.({ message: 'worker failed to load' }))
    } else {
      // Like the opaque frame, the worker reports ready only after its code arrives.
      void (opts.loaded ?? Promise.resolve()).then(() => this.onmessage?.({ data: { kind: 'ready' } }))
    }
  }

  postMessage(request: LocalSandboxRequest): void {
    if (this.swallow(request)) return
    queueMicrotask(() => {
      if (this.terminated) return
      this.onmessage?.({ data: handleLocalSandboxRequest(this.core, request) })
    })
  }

  terminate(): void {
    this.terminated = true
  }
}
