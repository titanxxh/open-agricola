const images = new Map<string, Promise<HTMLImageElement>>()

export function bitmap(url: string) {
  const existing = images.get(url)
  if (existing) return existing
  const img = new Image()
  img.decoding = 'async'
  img.src = url
  const decoded = img.decode().then(
    () => img,
    (e) => {
      images.delete(url)
      throw e
    },
  )
  images.set(url, decoded)
  return decoded
}

export function prepare(canvas: HTMLCanvasElement, plan: { width: number; height: number }, density: number) {
  canvas.width = Math.round(plan.width * density)
  canvas.height = Math.round(plan.height * density)
  const context = canvas.getContext('2d')
  if (!context) throw new Error('2D canvas unavailable')
  context.scale(canvas.width / plan.width, canvas.height / plan.height)
  context.lineCap = 'round'
  context.lineJoin = 'round'
  return context
}

export function animateCanvas(
  layer: HTMLElement,
  render: (seconds: number) => void,
  initiallyPaused: boolean,
) {
  let disposed = false,
    visible = true,
    paused = initiallyPaused,
    ready = false
  let previous = 0,
    time = 0,
    frame = 0
  const draw = (now: number) => {
    if (disposed) return
    const elapsed = now - previous
    if (elapsed >= 1000 / 30 - 1) {
      time += previous ? Math.min(0.1, elapsed / 1000) : 0
      previous = now
      render(time)
    }
    frame = requestAnimationFrame(draw)
  }
  const sync = () => {
    cancelAnimationFrame(frame)
    previous = 0
    if (!paused && !document.hidden && visible && ready && !disposed) frame = requestAnimationFrame(draw)
  }
  const observer =
    typeof IntersectionObserver === 'undefined'
      ? null
      : new IntersectionObserver((entries) => {
          visible = entries[entries.length - 1].isIntersecting
          sync()
        })
  observer?.observe(layer)
  document.addEventListener('visibilitychange', sync)
  return {
    refresh() {
      if (disposed) return
      render(time)
      if (!ready) {
        ready = true
        sync()
      }
    },
    pause(value: boolean) {
      if (paused === value) return
      paused = value
      sync()
    },
    dispose() {
      disposed = true
      observer?.disconnect()
      document.removeEventListener('visibilitychange', sync)
      cancelAnimationFrame(frame)
    },
  }
}
