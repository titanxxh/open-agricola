const GUEST_ID_PREFIX = 'guest:'

export const guestWorkerId = (index: number): string => `${GUEST_ID_PREFIX}${index}`

export const isGuestWorkerId = (workerId: unknown): workerId is string =>
  typeof workerId === 'string' && workerId.startsWith(GUEST_ID_PREFIX)

export const guestWorkerIndex = (workerId: string): number => {
  const index = isGuestWorkerId(workerId) ? Number(workerId.slice(GUEST_ID_PREFIX.length)) : Number.NaN
  return Number.isFinite(index) ? index : 0
}
