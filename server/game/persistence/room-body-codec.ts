import { gunzipSync, gzipSync } from 'node:zlib'

export const ROOM_BODY_ENCODING = 'gzip-base64-v1'

export const encodeRoomBody = (
  json: string,
  queryFields?: { state: object; sessionCursor: object; lobbyJson?: string },
): string => {
  const compressed = gzipSync(json, { level: 1 }).toString('base64')
  const envelope = JSON.stringify({ roomBodyEncoding: ROOM_BODY_ENCODING, data: compressed, ...queryFields })
  return Buffer.byteLength(envelope) < Buffer.byteLength(json) ? envelope : json
}

export const parseRoomBody = (json: string): unknown => {
  const body = JSON.parse(json) as unknown
  if (!body || typeof body !== 'object' || !Object.hasOwn(body, 'roomBodyEncoding')) return body
  const envelope = body as { roomBodyEncoding: unknown; data?: unknown }
  if (envelope.roomBodyEncoding !== ROOM_BODY_ENCODING || typeof envelope.data !== 'string') {
    throw new Error('Invalid Room body encoding')
  }
  return JSON.parse(gunzipSync(Buffer.from(envelope.data, 'base64')).toString('utf8')) as unknown
}
