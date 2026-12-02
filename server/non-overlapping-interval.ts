export function setNonOverlappingInterval(
  run: () => Promise<void>, intervalMs: number, onError: (error: unknown) => void,
): NodeJS.Timeout {
  let running = false
  return setInterval(async () => {
    if (running) return
    running = true
    try { await run() }
    catch (error) { onError(error) }
    finally { running = false }
  }, intervalMs)
}
