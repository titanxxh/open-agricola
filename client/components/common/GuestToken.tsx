import type { PlayerState } from '../../../shared/contract/types'
import guestIcon from './guest-icon.svg'

export function GuestToken({ color }: { color: PlayerState['color'] }) {
  return (
    <span className={`action-guest action-farmer-${color}`}>
      <img className="action-guest-icon" src={guestIcon} alt="" draggable={false} />
    </span>
  )
}
