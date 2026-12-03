import type { ReplayPackageSegmentDescriptor } from '../../shared/replay-package/format'

type Prefetched = {
  segmentNo: number
  controller: AbortController
  /** Null when the request failed. */
  result: Promise<string | null>
  done: boolean
  /** The text once it has arrived. */
  json: string | null
}

/** Holds at most one segment that playback will need next, as undecoded text. */
export class SegmentPrefetch {
  private current: Prefetched | null = null

  /** Does nothing for the segment it already holds, also when reading it failed. */
  start(
    segment: ReplayPackageSegmentDescriptor,
    read: (signal: AbortSignal) => Promise<string | null>,
  ): void {
    if (this.current?.segmentNo === segment.segmentNo) return
    this.current?.controller.abort()
    const controller = new AbortController()
    const entry: Prefetched = {
      segmentNo: segment.segmentNo,
      controller,
      done: false,
      json: null,
      result: read(controller.signal).catch(() => null).then((json) => {
        entry.done = true
        entry.json = json
        return json
      }),
    }
    this.current = entry
  }

  /** Stops a running request. Text that has already arrived is kept. */
  cancel(): void {
    if (this.current?.done) return
    this.current?.controller.abort()
    this.current = null
  }

  /** The text of this segment if it has arrived. */
  takeReady(segment: ReplayPackageSegmentDescriptor): string | null {
    if (this.current?.segmentNo !== segment.segmentNo || this.current.json === null) return null
    const { json } = this.current
    this.current = null
    return json
  }

  /** The text of this segment, also from a running request. Anything else held is dropped. */
  async take(segment: ReplayPackageSegmentDescriptor, signal: AbortSignal): Promise<string | null> {
    const entry = this.current
    this.current = null
    if (!entry) return null
    if (entry.segmentNo !== segment.segmentNo) {
      entry.controller.abort()
      return null
    }
    signal.addEventListener('abort', () => entry.controller.abort(), { once: true })
    return entry.result
  }
}
