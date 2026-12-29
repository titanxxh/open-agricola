import type { PlayerState } from '../../../shared/contract/types'

export function WorkerIcons({ color, count }: { color: PlayerState['color']; count: number }) {
  return (
    <span className="worker-icons" aria-hidden="true">
      {Array.from({ length: count }, (_, index) => (
        <span key={index} className="worker-icon"><span className={`action-farmer-${color}`} /></span>
      ))}
    </span>
  )
}
