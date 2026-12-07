import { afterEach, describe, expect, it, vi } from 'vitest'
import { openaiCompatStreamChat } from '../openai-compat'
import type { LlmConfig } from '../types'

const config: LlmConfig = { provider: 'deepseek', model: 'm', apiKey: 'k' }
const streamOf = (text: string) => new Response(new ReadableStream({
  start(controller) {
    controller.enqueue(new TextEncoder().encode(text))
    controller.close()
  },
}))
const collect = async () => {
  const chunks: string[] = []
  for await (const chunk of openaiCompatStreamChat([], 'system', config, 'https://llm.test/v1')) chunks.push(chunk)
  return chunks
}

afterEach(() => { vi.unstubAllGlobals() })

describe('openaiCompatStreamChat', () => {
  it('yields deltas and skips keep-alive comments and the done marker', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => streamOf(': ping\ndata: {"choices":[{"delta":{"content":"Hel"}}]}\ndata: {"choices":[{"delta":{"content":"lo"}}]}\ndata: [DONE]\n')))
    expect(await collect()).toEqual(['Hel', 'lo'])
  })

  it('fails the stream on a malformed data chunk instead of dropping it', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => streamOf('data: {"choices":[{"delta":{"content":"Hel"}}]}\ndata: {"choices":[\n')))
    await expect(collect()).rejects.toThrow('Malformed stream chunk: {"choices":[')
  })
})
