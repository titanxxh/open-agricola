export async function releaseAll(steps: Array<() => unknown>): Promise<void> {
  const errors: unknown[] = []
  for (let step = steps.shift(); step; step = steps.shift()) {
    try { await step() } catch (error) { errors.push(error) }
  }
  if (errors.length === 1) throw errors[0]
  if (errors.length > 1) throw new AggregateError(errors, `${errors.length} release steps failed`)
}

export function releaseQueue(onLateFailure: (error: unknown) => void = error => console.error('[release] late cleanup failed', error)) {
  const steps: Array<() => unknown> = []
  let closed = false
  return {
    register(step: () => unknown): void {
      if (!closed) steps.push(step)
      else void (async () => step())().catch(onLateFailure)
    },
    release(): Promise<void> {
      closed = true
      return releaseAll(steps.reverse())
    },
  }
}
