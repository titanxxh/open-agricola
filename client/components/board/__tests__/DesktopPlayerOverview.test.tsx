// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { t } from '../../../../shared/i18n'
import type { ClientGameState } from '../../../services/rehydrate'
import guestIcon from '../../common/guest-icon.svg'
import { DesktopPlayerOverview } from '../DesktopPlayerOverview'
import { isBeforeHarvestFeeding } from '../harvest-need'

const player = (id: string, color: 'red' | 'blue'): ClientGameState['players'][number] => ({
  id,
  color,
  resources: { wood: 3, food: 2 },
  playerPanelSummary: { family: { used: 2, limit: 5 } },
  harvestRequirements: { round: 4, food: 4, fuel: 2 },
} as ClientGameState['players'][number])

const players = [player('p1', 'red'), player('p2', 'blue')]
const playerNames = { p1: 'Ada', p2: 'Bea' }
const scores = [{ playerId: 'p1', total: 4 }, { playerId: 'p2', total: 7 }]

describe('DesktopPlayerOverview current turn', () => {
  const renderNeeds = (currentRound: number, beforeFeeding: boolean, food: number, fuel?: number) => {
    const first = { ...players[0]!, resources: { ...players[0]!.resources, food, ...(fuel === undefined ? {} : { fuel }) } }
    return render(<DesktopPlayerOverview
      locale="en" currentRound={currentRound} beforeFeeding={beforeFeeding} players={[first]} playerNames={playerNames} scores={scores}
      viewedPlayerId="p1" currentPlayerId="p2" onViewPlayer={() => {}}
    />).container
  }

  it.each([
    { currentRound: 2, countdown: 'Harvest in 2 rounds' },
    { currentRound: 3, countdown: 'Harvest in 1 round' },
    { currentRound: 4, countdown: 'Harvest this round' },
  ])('puts the harvest need behind the food and fuel held: $countdown', ({ currentRound, countdown }) => {
    renderNeeds(currentRound, true, 3, 1)
    expect(screen.getByRole('img', { name: `Food: 3 · Feeding requires 4 food · ${countdown}` })).toHaveTextContent(/^3\/4$/)
    expect(screen.getByRole('img', { name: `Fuel: 1 · Heating requires 2 fuel · ${countdown}` })).toHaveTextContent(/^1\/2$/)
    expect(screen.queryByText(countdown)).toBeNull()
  })

  it.each([
    { name: 'food and fuel are short in the harvest round', round: 4, beforeFeeding: true, food: 3, fuel: 1, short: ['3/4', '1/2'] },
    { name: 'only the short one of the two', round: 4, beforeFeeding: true, food: 4, fuel: 1, short: ['1/2'] },
    { name: 'nothing when both are covered', round: 4, beforeFeeding: true, food: 4, fuel: 2, short: [] },
    { name: 'nothing before the harvest round', round: 3, beforeFeeding: true, food: 0, fuel: 0, short: [] },
    { name: 'nothing once feeding has taken the food', round: 4, beforeFeeding: false, food: 0, fuel: 0, short: [] },
  ] as const)('highlights $name', ({ round, beforeFeeding, food, fuel, short }) => {
    const container = renderNeeds(round, beforeFeeding, food, fuel)
    expect([...container.querySelectorAll('.harvest-need--short')].map(need => need.textContent)).toEqual(short)
  })

  it('shows the Guests a player can still dispatch this round right after the family members', () => {
    const first = players[0]!
    const ada = { ...first, playerPanelSummary: { ...first.playerPanelSummary, guests: { pending: 1 } } }
    const { container } = render(<DesktopPlayerOverview
      locale="en" currentRound={2} beforeFeeding players={[ada, players[1]!]} playerNames={playerNames} scores={scores}
      viewedPlayerId="p1" currentPlayerId="p2" onViewPlayer={() => {}}
    />)
    const guests = (color: string) => container.querySelector(`[data-player-color="${color}"] [data-testid="player-pending-guests"]`)

    expect(guests('red')).toHaveTextContent(/^1$/)
    expect(guests('red')).toHaveAccessibleName(t('en', 'ui.guest.pending', { count: 1 }))
    expect(guests('red')?.querySelector('img')).toHaveAttribute('src', guestIcon)
    expect(guests('red')?.previousElementSibling).toHaveAttribute('title', t('en', 'ui.family'))
    expect(guests('red')?.previousElementSibling).toHaveTextContent('2/5')
    expect(guests('blue')).toBeNull()
  })

  it('shows one figure for each person a player can still place this round, down to none', () => {
    const [first, second] = players
    const withWorkers = (source: typeof first, available: number) =>
      ({ ...source!, playerPanelSummary: { ...source!.playerPanelSummary, workers: { available } } })
    const { container } = render(<DesktopPlayerOverview
      locale="en" currentRound={2} beforeFeeding players={[withWorkers(first, 2), withWorkers(second, 0)]} playerNames={playerNames} scores={scores}
      viewedPlayerId="p1" currentPlayerId="p2" onViewPlayer={() => {}}
    />)
    const workers = (color: string) => container.querySelector(`[data-player-color="${color}"] [data-testid="player-available-workers"]`)

    expect(workers('red')).toHaveAccessibleName(`${t('en', 'ui.workers')}: 2`)
    expect(workers('red')?.querySelectorAll('.worker-icon > .action-farmer-red')).toHaveLength(2)
    expect(workers('blue')).toHaveAccessibleName(`${t('en', 'ui.workers')}: 0`)
    expect(workers('blue')?.querySelectorAll('.worker-icon')).toHaveLength(0)
  })

  it('marks the turn player separately from the farm being viewed', () => {
    const { container } = render(<DesktopPlayerOverview
      locale="en" currentRound={2} beforeFeeding players={players} playerNames={playerNames} scores={scores}
      viewedPlayerId="p1" currentPlayerId="p2" onViewPlayer={() => {}}
    />)
    const ada = screen.getByRole('button', { name: /Ada/ })
    const bea = screen.getByRole('button', { name: /Bea/ })
    expect(ada).toHaveAttribute('aria-pressed', 'true')
    expect(ada).not.toHaveAttribute('aria-current')
    expect(bea).toHaveAttribute('aria-pressed', 'false')
    expect(bea).toHaveAttribute('aria-current', 'true')
    expect(bea).toHaveAccessibleName(expect.stringContaining(t('en', 'ui.currentPlayer')))
    expect(ada).not.toHaveAccessibleName(expect.stringContaining(t('en', 'ui.currentPlayer')))
    expect(bea.querySelector('.turn-marker')).toHaveAccessibleName(t('en', 'ui.currentPlayer'))
    expect(container.querySelector('[data-player-color="blue"]')).toHaveClass('is-current-turn')
    expect(container.querySelector('[data-player-color="red"]')).not.toHaveClass('is-current-turn')
  })

  it('keeps both cues when the viewed farm belongs to the current player', () => {
    render(<DesktopPlayerOverview
      locale="en" currentRound={2} beforeFeeding players={players} playerNames={playerNames} scores={scores}
      viewedPlayerId="p1" currentPlayerId="p1" onViewPlayer={() => {}}
    />)
    const ada = screen.getByRole('button', { name: /Ada/ })
    expect(ada).toHaveAttribute('aria-pressed', 'true')
    expect(ada).toHaveAttribute('aria-current', 'true')
    expect(ada.closest('.desktop-player-overview__player')).toHaveClass('is-current-turn')
  })

  it('switches the viewed farm from the keyboard', async () => {
    const user = userEvent.setup()
    const onViewPlayer = vi.fn()
    render(<DesktopPlayerOverview
      locale="en" currentRound={2} beforeFeeding players={players} playerNames={playerNames} scores={scores}
      viewedPlayerId="p1" currentPlayerId="p2" onViewPlayer={onViewPlayer}
    />)
    const bea = screen.getByRole('button', { name: /Bea/ })
    bea.focus()
    expect(bea).toHaveFocus()
    await user.keyboard('{Enter}')
    expect(onViewPlayer).toHaveBeenCalledWith('p2')
  })
})

describe('isBeforeHarvestFeeding', () => {
  it.each([
    { round: 7, roundPhase: 'work', completedFeedingPhases: 1, expected: true },
    { round: 7, roundPhase: 'returning-home', completedFeedingPhases: 1, expected: true },
    { round: 7, roundPhase: 'harvest', completedFeedingPhases: 1, expected: true },
    { round: 7, roundPhase: 'field', completedFeedingPhases: 1, expected: true },
    { round: 7, roundPhase: 'feeding', completedFeedingPhases: 1, expected: false },
    { round: 7, roundPhase: 'breeding', completedFeedingPhases: 2, expected: false },
    { round: 7, roundPhase: 'harvest', completedFeedingPhases: 2, expected: false },
  ] as const)('is $expected in $roundPhase with $completedFeedingPhases feedings done', ({ expected, ...state }) => {
    expect(isBeforeHarvestFeeding(state)).toBe(expected)
  })
})
