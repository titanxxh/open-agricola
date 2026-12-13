import { createHash } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { gunzipSync, gzipSync } from 'node:zlib'
import { applyJsonPatch, isJsonObject as isObject, type JsonPatchOperation, type JsonValue } from '../../shared/replay-package/json-patch.ts'
import { isCapturedHistoryRecord } from '../../shared/session/history-streams.ts'

export type { JsonValue } from '../../shared/replay-package/json-patch.ts'
export type ReplayDeltaOperation = JsonPatchOperation

export type EncodedReplayFrame = {
  payloadKind: 'checkpoint' | 'delta'
  payloadGzip: Buffer
  checkpointStepNo: number
  frameHash: string
}

const canonicalHistoryRecords = new WeakMap<object, string>()
const quotedKeys = new Map<string, string>()

const quotedKey = (key: string): string => {
  const known = quotedKeys.get(key)
  if (known !== undefined) return known
  const quoted = JSON.stringify(key)
  if (key.length <= 64 && quotedKeys.size < 1024) quotedKeys.set(key, quoted)
  return quoted
}

const canonical = (value: unknown, inArray: boolean): string | undefined => {
  if (value === null) return 'null'
  if (typeof value === 'string') return JSON.stringify(value)
  if (typeof value === 'boolean') return value ? 'true' : 'false'
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : 'null'
  if (Array.isArray(value)) {
    return `[${value.map((entry) => canonical(entry, true) ?? 'null').join(',')}]`
  }
  if (typeof value === 'object') {
    const cacheable = isCapturedHistoryRecord(value)
    const cached = cacheable ? canonicalHistoryRecords.get(value) : undefined
    if (cached !== undefined) return cached
    let encodedObject = '{'
    let separator = ''
    for (const key of Object.keys(value).sort()) {
      const encoded = canonical((value as Record<string, unknown>)[key], false)
      if (encoded === undefined) continue
      encodedObject += `${separator}${quotedKey(key)}:${encoded}`
      separator = ','
    }
    const encoded = `${encodedObject}}`
    if (cacheable) canonicalHistoryRecords.set(value, encoded)
    return encoded
  }
  if (typeof value === 'bigint') throw new TypeError('BigInt is not JSON serializable')
  return inArray ? 'null' : undefined
}

export const canonicalJson = (value: unknown): string => {
  const encoded = canonical(value, false)
  if (encoded === undefined) throw new TypeError('value is not JSON serializable')
  return encoded
}

export const frameHash = (frame: unknown): string =>
  createHash('sha256').update(canonicalJson(frame)).digest('hex')

const escapePointer = (value: string): string => value.replaceAll('~', '~0').replaceAll('/', '~1')

const buildDelta = (
  before: JsonValue,
  after: JsonValue,
  parent: string,
  operations: ReplayDeltaOperation[],
  child?: string | number,
): void => {
  if (Object.is(before, after)) return
  const path = child === undefined ? parent : `${parent}/${typeof child === 'string' ? escapePointer(child) : child}`
  if (Array.isArray(before) && Array.isArray(after)) {
    if (path === '/log' && before.length !== after.length) {
      const [shorter, longer] = before.length < after.length ? [before, after] : [after, before]
      const offset = longer.length - shorter.length
      if (shorter.every((item, index) => Object.is(item, longer[offset + index]) || isDeepStrictEqual(item, longer[offset + index]))) {
        if (before.length < after.length) {
          for (let index = 0; index < offset; index += 1) {
            operations.push({ op: 'add', path: `${path}/${index}`, value: structuredClone(after[index]!) })
          }
        } else {
          for (let index = offset - 1; index >= 0; index -= 1) {
            operations.push({ op: 'remove', path: `${path}/${index}` })
          }
        }
        return
      }
    }
    const sharedLength = Math.min(before.length, after.length)
    for (let index = 0; index < sharedLength; index += 1) {
      buildDelta(before[index]!, after[index]!, path, operations, index)
    }
    for (let index = before.length - 1; index >= after.length; index -= 1) {
      operations.push({ op: 'remove', path: `${path}/${index}` })
    }
    for (let index = before.length; index < after.length; index += 1) {
      operations.push({ op: 'add', path: `${path}/${index}`, value: structuredClone(after[index]!) })
    }
    return
  }
  if (isObject(before) && isObject(after)) {
    const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])].sort()
    for (const key of keys) {
      if (!Object.hasOwn(before, key)) {
        operations.push({ op: 'add', path: `${path}/${escapePointer(key)}`, value: structuredClone(after[key]!) })
      } else if (!Object.hasOwn(after, key)) {
        operations.push({ op: 'remove', path: `${path}/${escapePointer(key)}` })
      } else {
        buildDelta(before[key]!, after[key]!, path, operations, key)
      }
    }
    return
  }
  operations.push({ op: 'replace', path, value: structuredClone(after) })
}

export const createReplayDelta = (
  before: JsonValue,
  after: JsonValue,
): ReplayDeltaOperation[] => {
  const operations: ReplayDeltaOperation[] = []
  buildDelta(before, after, '', operations)
  return operations
}

export type ReplayDeltaApplication = {
  inPlace?: boolean
  shared?: boolean
}

export const applyReplayDelta = (
  frame: JsonValue,
  operations: readonly ReplayDeltaOperation[],
  { inPlace = false, shared = false }: ReplayDeltaApplication = {},
): JsonValue => shared
  ? applyJsonPatch(frame, operations)
  : applyJsonPatch(
      inPlace ? frame : structuredClone(frame),
      inPlace ? operations : structuredClone(operations),
      { inPlace: true },
    )

export const encodeReplayFrame = (input: {
  frame: JsonValue
  previousFrame: JsonValue | null
  stepNo: number
  previousCheckpointStepNo: number
}): EncodedReplayFrame => {
  const fullJson = canonicalJson(input.frame)
  const hash = createHash('sha256').update(fullJson).digest('hex')
  const scheduledCheckpoint = input.previousFrame === null || input.stepNo % 16 === 0
  if (!scheduledCheckpoint) {
    const deltaJson = JSON.stringify(createReplayDelta(input.previousFrame!, input.frame))
    if (Buffer.byteLength(deltaJson) < Buffer.byteLength(fullJson)) {
      return {
        payloadKind: 'delta',
        payloadGzip: gzipSync(deltaJson),
        checkpointStepNo: input.previousCheckpointStepNo,
        frameHash: hash,
      }
    }
  }
  return {
    payloadKind: 'checkpoint',
    payloadGzip: gzipSync(fullJson),
    checkpointStepNo: input.stepNo,
    frameHash: hash,
  }
}

const isReplayDelta = (value: unknown): value is ReplayDeltaOperation[] =>
  Array.isArray(value) && value.every((operation) => {
    if (!operation || typeof operation !== 'object') return false
    const candidate = operation as Record<string, unknown>
    if (typeof candidate.path !== 'string') return false
    if (candidate.op === 'remove') return true
    return (candidate.op === 'add' || candidate.op === 'replace') && 'value' in candidate
  })

export const decodeReplayFrame = (
  previousFrame: JsonValue | null,
  encoded: EncodedReplayFrame,
  application: ReplayDeltaApplication = {},
): JsonValue => {
  let parsed: unknown
  try {
    parsed = JSON.parse(gunzipSync(encoded.payloadGzip).toString('utf8')) as unknown
  } catch {
    throw new Error('invalid replay payload')
  }
  let frame: JsonValue
  if (encoded.payloadKind === 'checkpoint') {
    frame = parsed as JsonValue
  } else {
    if (previousFrame === null || !isReplayDelta(parsed)) throw new Error('invalid replay payload')
    try {
      frame = applyReplayDelta(previousFrame, parsed, application)
    } catch {
      throw new Error('invalid replay payload')
    }
  }
  if (frameHash(frame) !== encoded.frameHash) throw new Error('replay frame hash mismatch')
  return frame
}
