import type { HarvestNeeds } from './harvest-need'

export function HarvestNeedAmount({ resource, held, needs }: { resource: 'food' | 'fuel'; held: number; needs: HarvestNeeds }) {
  const { currentRound, beforeFeeding, requirements } = needs
  const required = requirements?.[resource]
  if (!requirements || typeof required !== 'number') return held
  const isShort = held < required && requirements.round === currentRound && beforeFeeding
  return (
    <span className={`harvest-need${isShort ? ' harvest-need--short' : ''}`}>
      {held}<span className="harvest-need__required">/{required}</span>
    </span>
  )
}
