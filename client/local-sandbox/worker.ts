import { handleLocalSandboxRequest, LocalSandboxCore } from './worker-core.ts'
import { stripWorkerCapabilities } from './worker-capabilities.ts'
import { ensureRandomUUID } from './worker-crypto.ts'
import type { LocalSandboxRequest, LocalSandboxResponse } from './protocol.ts'

ensureRandomUUID()

{
  const failures = stripWorkerCapabilities(self as unknown as Record<string, unknown>)
  if (failures.length) {
    console.warn(`[local-sandbox] could not remove worker globals: ${failures.join(', ')}`)
  }
}

const core = new LocalSandboxCore()

const post = (message: LocalSandboxResponse) => {
  ;(self as unknown as { postMessage(msg: LocalSandboxResponse): void }).postMessage(message)
}

self.onmessage = (event: MessageEvent<LocalSandboxRequest>) => {
  post(handleLocalSandboxRequest(core, event.data))
}

post({ kind: 'ready', origin: self.origin })
