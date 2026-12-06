import type { ReplayPackageSegmentDescriptor } from '../../shared/replay-package/format'

type Prefetched = {
  segmentNo: number
  controller: AbortController
  result: Promise<string | null>
  done: boolean
  json: string | null
}

export class SegmentPrefetch {
  private current: Prefetched | null = null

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

  cancel(): void {
    if (this.current?.done) return
    this.current?.controller.abort()
    this.current = null
  }

  takeReady(segment: ReplayPackageSegmentDescriptor): string | null {
    if (this.current?.segmentNo !== segment.segmentNo || this.current.json === null) return null
    const { json } = this.current
    this.current = null
    return json
  }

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
