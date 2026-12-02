import { expect, it, vi } from 'vitest'
import { setNonOverlappingInterval } from '../non-overlapping-interval'

it('skips overlapping ticks independently and resumes after either completion or failure', async () => {
  vi.useFakeTimers()
  const delivery = Promise.withResolvers<void>()
  const rejection = Promise.withResolvers<void>()
  const deliver = vi.fn().mockReturnValueOnce(delivery.promise).mockResolvedValue(undefined)
  const push = vi.fn().mockReturnValueOnce(rejection.promise).mockResolvedValue(undefined)
  const onError = vi.fn()
  const deliveryTimer = setNonOverlappingInterval(deliver, 5_000, onError)
  const pushTimer = setNonOverlappingInterval(push, 5_000, onError)
  try {
    await vi.advanceTimersByTimeAsync(15_000)
    expect(deliver).toHaveBeenCalledTimes(1)
    expect(push).toHaveBeenCalledTimes(1)
    delivery.resolve()
    await vi.advanceTimersByTimeAsync(5_000)
    expect(deliver).toHaveBeenCalledTimes(2)
    expect(push).toHaveBeenCalledTimes(1)
    const failure = new Error('Push failed')
    rejection.reject(failure)
    await vi.advanceTimersByTimeAsync(5_000)
    expect(onError).toHaveBeenCalledExactlyOnceWith(failure)
    expect(deliver).toHaveBeenCalledTimes(3)
    expect(push).toHaveBeenCalledTimes(2)
  } finally {
    clearInterval(deliveryTimer)
    clearInterval(pushTimer)
    vi.useRealTimers()
  }
})
