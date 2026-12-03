export type JsonValue =
  | null
  | boolean
  | number
  | string
  | JsonValue[]
  | { [key: string]: JsonValue }

export type JsonPatchOperation =
  | { op: 'add'; path: string; value: JsonValue }
  | { op: 'remove'; path: string }
  | { op: 'replace'; path: string; value: JsonValue }

export const isJsonObject = (value: JsonValue): value is Record<string, JsonValue> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const unescapePointer = (value: string): string => {
  if (/~(?:[^01]|$)/.test(value)) throw new Error('invalid JSON pointer')
  return value.replaceAll('~1', '/').replaceAll('~0', '~')
}

const pointerParts = (path: string): string[] => {
  if (path === '') return []
  if (!path.startsWith('/')) throw new Error('invalid JSON pointer')
  return path.slice(1).split('/').map(unescapePointer)
}

const arrayIndex = (raw: string, length: number, allowEnd: boolean): number => {
  if (!/^(0|[1-9]\d*)$/.test(raw)) throw new Error('invalid array index')
  const index = Number(raw)
  if (index > length || (!allowEnd && index >= length)) throw new Error('array index out of bounds')
  return index
}

const setOwn = (target: Record<string, JsonValue>, key: string, value: JsonValue): void => {
  Object.defineProperty(target, key, { value, enumerable: true, configurable: true, writable: true })
}

/**
 * By default the input document is left unchanged and the result shares every
 * part the patch does not touch with it. With `inPlace` the caller hands over
 * the document and the operation values, which are mutated or adopted.
 */
export const applyJsonPatch = (
  document: JsonValue,
  operations: readonly JsonPatchOperation[],
  { inPlace = false }: { inPlace?: boolean } = {},
): JsonValue => {
  const owned = new Set<object>()
  const writable = (value: JsonValue): JsonValue => {
    if (inPlace || typeof value !== 'object' || value === null || owned.has(value)) return value
    const copy = Array.isArray(value) ? value.slice() : { ...value }
    owned.add(copy)
    return copy
  }
  let result = document
  for (const operation of operations) {
    const parts = pointerParts(operation.path)
    if (parts.length === 0) {
      if (operation.op === 'remove') throw new Error('cannot remove replay frame root')
      result = operation.value
      continue
    }
    result = writable(result)
    let parent: JsonValue = result
    for (const part of parts.slice(0, -1)) {
      let child: JsonValue
      if (Array.isArray(parent)) {
        const index = arrayIndex(part, parent.length, false)
        child = writable(parent[index]!)
        parent[index] = child
      } else if (isJsonObject(parent) && Object.hasOwn(parent, part)) {
        child = writable(parent[part]!)
        setOwn(parent, part, child)
      } else {
        throw new Error('JSON pointer does not exist')
      }
      parent = child
    }
    const key = parts.at(-1)!
    if (Array.isArray(parent)) {
      const index = arrayIndex(key, parent.length, operation.op === 'add')
      if (operation.op === 'add') parent.splice(index, 0, operation.value)
      else if (operation.op === 'remove') parent.splice(index, 1)
      else parent[index] = operation.value
    } else if (isJsonObject(parent)) {
      if (operation.op === 'remove') {
        if (!Object.hasOwn(parent, key)) throw new Error('JSON pointer does not exist')
        delete parent[key]
      } else {
        if (operation.op === 'replace' && !Object.hasOwn(parent, key)) {
          throw new Error('JSON pointer does not exist')
        }
        setOwn(parent, key, operation.value)
      }
    } else {
      throw new Error('JSON pointer parent is not a container')
    }
  }
  return result
}
