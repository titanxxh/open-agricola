import { describe, expect, it } from 'vitest'
import { gzipSync, gunzipSync } from 'node:zlib'
import { applyReplayDelta, createReplayDelta, decodeReplayFrame, encodeReplayFrame, frameHash, type JsonValue } from '../replay-codec.ts'

describe('Replay delta with shared immutable history', () => {
  it('reads indexed v1 log deltas followed by head insertion and undo with duplicate entries', () => {
    const old = { key: 'old', params: { value: 1 } }
    const first = { key: 'first' }
    const second = { key: 'second' }
    const checkpoint = { stable: 'x'.repeat(512), log: [old] }
    const legacy = { ...checkpoint, log: [old, old] }
    const legacyDelta = {
      payloadKind: 'delta' as const,
      payloadGzip: gzipSync(JSON.stringify([{ op: 'add', path: '/log/1', value: old }])),
      checkpointStepNo: 0,
      frameHash: frameHash(legacy),
    }
    const frames = [legacy, { ...legacy, log: [first, second, old, old] }, legacy]
    let previous = decodeReplayFrame(checkpoint, legacyDelta)
    for (const [index, operations] of [
      [{ op: 'add', path: '/log/0', value: first }, { op: 'add', path: '/log/1', value: second }],
      [{ op: 'remove', path: '/log/1' }, { op: 'remove', path: '/log/0' }],
    ].entries()) {
      const frame = structuredClone(frames[index + 1]!)
      const encoded = encodeReplayFrame({ previousFrame: previous, frame, stepNo: index + 2, previousCheckpointStepNo: 0 })
      expect(encoded.payloadKind).toBe('delta')
      expect(JSON.parse(gunzipSync(encoded.payloadGzip).toString())).toEqual(operations)
      previous = decodeReplayFrame(previous, encoded)
      expect(previous).toEqual(frame)
      expect(encoded.frameHash).toBe(frameHash(frame))
    }
  })

  it('preserves an edit inside the retained suffix when undo also removes a log entry', () => {
    const before = { log: [{ key: 'new' }, { key: 'old', value: 1 }, { key: 'last' }] }
    const after = { log: [{ key: 'old', value: 2 }, { key: 'last' }] }
    expect(applyReplayDelta(before, createReplayDelta(before, after))).toEqual(after)
    expect(applyReplayDelta(after, createReplayDelta(after, before))).toEqual(before)
  })

  it('preserves the delta when a Frame reuses an entire history array', () => {
    const record = { id: 'event-1', params: { food: 1 } }
    Object.freeze(record.params)
    Object.freeze(record)
    const events = [record]
    Object.freeze(events)
    const before: JsonValue = { events, round: 1 }
    const after: JsonValue = { events, round: 2 }

    const delta = createReplayDelta(before, after)
    expect(delta).toEqual([{ op: 'replace', path: '/round', value: 2 }])
    expect(delta).toEqual(createReplayDelta(structuredClone(before), structuredClone(after)))
    expect(applyReplayDelta(before, delta)).toEqual(after)
    expect(createReplayDelta(before, before)).toEqual([])
    expect(before).toEqual({ events: [{ id: 'event-1', params: { food: 1 } }], round: 1 })
  })

  it('preserves replacement and tail-removal operations around shared records', () => {
    const shared = { id: 'event-1', params: { food: 1 } }
    Object.freeze(shared.params)
    Object.freeze(shared)
    const before: JsonValue = {
      events: [shared, { id: 'event-2', params: { food: 2 } }, { id: 'event-3' }],
      round: 1,
    }
    const after: JsonValue = {
      events: [shared, { id: 'event-2', params: { food: 3 } }],
      round: 2,
    }

    const delta = createReplayDelta(before, after)
    expect(delta).toEqual([
      { op: 'replace', path: '/events/1/params/food', value: 3 },
      { op: 'remove', path: '/events/2' },
      { op: 'replace', path: '/round', value: 2 },
    ])
    expect(delta).toEqual(createReplayDelta(structuredClone(before), structuredClone(after)))
    expect(applyReplayDelta(before, delta)).toEqual(after)
    expect(applyReplayDelta(after, createReplayDelta(after, before))).toEqual(before)
  })

  it('still detects edits to separately captured bodies beneath shallow-frozen containers', () => {
    const before: JsonValue = Object.freeze({ body: { food: 1 } })
    const after: JsonValue = Object.freeze({ body: { food: 2 } })
    const delta = createReplayDelta(before, after)

    expect(delta).toEqual([{ op: 'replace', path: '/body/food', value: 2 }])
    expect(applyReplayDelta(before, delta)).toEqual(after)
  })
})
