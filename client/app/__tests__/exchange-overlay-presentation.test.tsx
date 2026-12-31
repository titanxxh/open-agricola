// @vitest-environment jsdom

import { fireEvent, render, screen, within } from '@testing-library/react'
import type { ComponentProps } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { emptyResources } from '../../../shared/contract/state-constants'
import { ExchangeOverlayPresentation, type ExchangeOverlayDraft } from '../exchange-overlay-presentation'
import { exchangeSourceLabel } from '../exchange-source-label'
import { buildExchangeCatalogOptions } from '../hooks/use-harvest-flow'

const baseDraft = (): ExchangeOverlayDraft => ({
  bake: {
    isActive: false,
    info: {},
    options: [],
    counts: {},
    limitById: {},
    summary: { ...emptyResources },
    hasSelection: false,
    hasSummary: false,
    updateCount: vi.fn(),
    reset: vi.fn(),
  },
  anytime: {
    isActive: false,
    options: [],
    counts: {},
    limitById: {},
    summary: { ...emptyResources },
    hasSelection: false,
    hasSummary: false,
    updateCount: vi.fn(),
  },
  harvest: {
    isActive: false,
    options: [],
    counts: {},
    limitById: {},
    heating: null,
    convertedFood: 0,
    begging: 0,
    summary: { ...emptyResources },
    hasSummary: false,
    updateCount: vi.fn(),
    reset: vi.fn(),
  },
})

const renderOverlay = (
  draft: ExchangeOverlayDraft,
  actions: Partial<ComponentProps<typeof ExchangeOverlayPresentation>['actions']> = {},
  props: Partial<ComponentProps<typeof ExchangeOverlayPresentation>> = {},
) => render(
  <ExchangeOverlayPresentation
    locale="en"
    isInteractive
    pendingChoice={{ promptKey: 'ui.interactionExchangeChoice', options: [], playerIndex: 0, spaceId: 'space' }}
    harvestPending={{ playerName: 'P1', remaining: 2, foodUsed: 1 }}
    draft={draft}
    cardLabel={(id) => id}
    {...props}
    actions={{
      confirmBakeExchange: vi.fn(),
      confirmAnytimeExchange: vi.fn(),
      cancelAnytimeExchange: vi.fn(),
      confirmHarvestFeed: vi.fn(),
      confirmHeating: vi.fn(),
      ...actions,
    }}
  />,
)

describe('ExchangeOverlayPresentation', () => {
  it('renders heating inside the exchange center with payment and sickness preview', () => {
    const draft = baseDraft()
    draft.harvest.isActive = true
    draft.harvest.heating = {
      required: 2, fuelUsed: 1, minimum: 0, maximum: 2, cardPayments: [], cardFuelUsed: 0, sickWorkers: 1,
      updatePayment: vi.fn(), updateCardPayment: vi.fn(),
    }
    const confirmHeating = vi.fn()
    const { container } = renderOverlay(draft, { confirmHeating }, { heatingPending: { playerName: 'P1', required: 2 } })
    expect(screen.getByText('Exchange Center')).toBeTruthy()
    expect(screen.getByText('P1 needs 2 fuel')).toBeTruthy()
    expect(screen.getByText('1/2 fuel · Newly sick 1')).toBeTruthy()
    expect(container.querySelectorAll('.exchange-overlay')).toHaveLength(1)
    expect(screen.queryByRole('spinbutton')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }))
    expect(confirmHeating).toHaveBeenCalledTimes(1)
  })

  it('offers each card source as its own part of the heating payment, up to its maximum', () => {
    const draft = baseDraft()
    const updateCardPayment = vi.fn()
    draft.harvest.isActive = true
    draft.harvest.heating = {
      required: 5, fuelUsed: 1, minimum: 0, maximum: 1, cardFuelUsed: 3, sickWorkers: 1, updatePayment: vi.fn(), updateCardPayment,
      cardPayments: [
        { key: 'Depot:peat', resource: 'fuel', source: 'Peat Cellar', paid: 1, maximum: 2 },
        { key: 'Depot:trees', resource: 'wood', source: 'Forest', paid: 2, maximum: 2 },
      ],
    }
    renderOverlay(draft, {}, { heatingPending: { playerName: 'P1', required: 5 } })
    expect(screen.getByText('4/5 fuel · Newly sick 1')).toBeTruthy()
    for (const [key, label, amount] of [
      ['Depot:peat', 'Fuel to pay from Peat Cellar', '1 Fuel'], ['Depot:trees', 'Wood to pay from Forest', '2 Wood'],
    ] as const) {
      const row = within(screen.getByTestId(`heating-payment-${key}`))
      expect(row.getByText(label)).toBeTruthy()
      expect(row.getByRole('img', { name: amount })).toBeTruthy()
      fireEvent.click(row.getByRole('button', { name: '+' }))
      fireEvent.click(row.getByRole('button', { name: '-' }))
    }
    expect(updateCardPayment.mock.calls).toEqual([['Depot:peat', 1], ['Depot:peat', -1], ['Depot:trees', -1]])
  })

  it('renders bake-bread overlay rows and actions', () => {
    const draft = baseDraft()
    const confirmBakeExchange = vi.fn()
    draft.bake.isActive = true
    draft.bake.options = [{ value: 'Major_Fireplace1', labelKey: 'Major_Fireplace1' }]
    draft.bake.info = { Major_Fireplace1: { food: 2, max: 3, paid: { grain: 1 } } }
    draft.bake.counts = { Major_Fireplace1: 1 }
    draft.bake.limitById = { Major_Fireplace1: 2 }
    draft.bake.summary = { ...emptyResources, food: 2, grain: 1 }
    draft.bake.hasSelection = true
    draft.bake.hasSummary = true

    renderOverlay(draft, { confirmBakeExchange })

    expect(screen.getByText('Bake Bread')).toBeTruthy()
    expect(screen.getByText('Major_Fireplace1')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }))
    expect(confirmBakeExchange).toHaveBeenCalledTimes(1)
  })

  it('renders a bake recipe that pays more than grain as goods with its use limit', () => {
    const draft = baseDraft()
    draft.bake.isActive = true
    draft.bake.options = [{ value: 'G061_PaperOven', labelKey: 'G061_PaperOven' }]
    draft.bake.info = { G061_PaperOven: { food: 6, max: 1, paid: { reed: 1, grain: 1 } } }
    draft.bake.limitById = { G061_PaperOven: 1 }

    const { container } = renderOverlay(draft)

    const rate = container.querySelector('.exchange-rate')
    expect(rate?.querySelector('.interaction-resource-exchange-arrow')).toBeTruthy()
    expect(rate?.querySelector('.res-icon-reed')).toBeTruthy()
    expect(rate?.querySelector('.res-icon-grain')).toBeTruthy()
    expect(rate?.textContent).toContain('maximum 1')
  })

  it('renders anytime exchange overlay rows and disabled confirm state', () => {
    const draft = baseDraft()
    const cancelAnytimeExchange = vi.fn()
    draft.anytime.isActive = true
    draft.anytime.options = [{
      id: 'Major_CookingHearth1-ex0',
      sourceId: 'Major_CookingHearth1',
      sourceName: 'Cooking Hearth',
      exchangeIndex: 0,
      from: { boar: 1 },
      to: { food: 3 },
      maxTimes: 2,
      tradeIndex: 0,
    }]
    draft.anytime.limitById = { 'Major_CookingHearth1-ex0': 2 }

    renderOverlay(draft, { cancelAnytimeExchange })

    expect(screen.getByText('Exchange Center')).toBeTruthy()
    expect(screen.getByTestId('anytime-exchange-option-Major_CookingHearth1-ex0')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Confirm' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(cancelAnytimeExchange).toHaveBeenCalledTimes(1)
  })

  it('renders harvest-feed overlay progress and confirm action', () => {
    const draft = baseDraft()
    const confirmHarvestFeed = vi.fn()
    draft.harvest.isActive = true
    draft.harvest.options = [{
      id: '__basic__-ex0',
      sourceId: '__basic__',
      sourceName: 'Basic conversion',
      exchangeIndex: 0,
      from: { grain: 1 },
      to: { food: 1 },
      maxTimes: 3,
    }]
    draft.harvest.counts = { '__basic__-ex0': 1 }
    draft.harvest.limitById = { '__basic__-ex0': 3 }
    draft.harvest.convertedFood = 1
    draft.harvest.begging = 1
    draft.harvest.summary = { ...emptyResources, food: 2, grain: 1, begging: 1 }
    draft.harvest.hasSummary = true

    renderOverlay(draft, { confirmHarvestFeed })

    expect(screen.getByText('P1 needs 2 food')).toBeTruthy()
    expect(screen.getByTestId('harvest-feed-option-__basic__-ex0')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }))
    expect(confirmHarvestFeed).toHaveBeenCalledTimes(1)
  })

  it('disables a rejected harvest-feed submission', () => {
    const draft = baseDraft()
    draft.harvest.isActive = true
    draft.harvest.options = [{
      id: '__basic__-ex0',
      sourceId: '__basic__',
      sourceName: 'Basic conversion',
      exchangeIndex: 0,
      from: { grain: 1 },
      to: { food: 1 },
      maxTimes: 1,
    }]

    renderOverlay(draft, {}, { harvestFeedConfirmDisabled: true })

    expect(screen.getByRole('button', { name: 'Confirm' })).toBeDisabled()
  })

  it('shows the resources after reserve cooking in the footer', () => {
    const catalog = [{ sourceId: 'Major_Fireplace1', exchangeIndex: 0, from: { sheep: 1 }, to: { food: 2 }, max: 2 }]
    const { container } = renderOverlay(baseDraft(), {}, {
      pendingChoice: null,
      reserveCooking: {
        draft: {
          options: buildExchangeCatalogOptions(catalog, 'en', id => id),
          counts: { 'Major_Fireplace1-ex0': 1 },
          limitById: { 'Major_Fireplace1-ex0': 2 },
          canConfirm: true,
          summary: { ...emptyResources, food: 3, sheep: 1 },
          hasSummary: true,
          updateCount: vi.fn(),
        },
        confirm: vi.fn(),
        cancel: vi.fn(),
      },
    })
    const summary = container.querySelector('.exchange-summary')
    expect(summary?.querySelector('[data-resource="food"]')?.getAttribute('data-amount')).toBe('3')
    expect(summary?.querySelector('[data-resource="sheep"]')?.getAttribute('data-amount')).toBe('1')
    expect(summary?.textContent).not.toContain('No resources')
  })

  it('names classic exchange cards in the viewer language', () => {
    const catalog = [{ sourceId: 'CWM095_MountainCave', exchangeIndex: 0, from: { wood: 1 }, to: { stone: 1 }, max: 1 }]
    for (const [locale, name, other] of [['zh', '山洞', 'Mountain Cave'], ['en', 'Mountain Cave', '山洞']] as const) {
      const draft = baseDraft()
      draft.harvest.isActive = true
      draft.harvest.options = buildExchangeCatalogOptions(catalog, locale, id => exchangeSourceLabel(locale, id))
      const { unmount } = renderOverlay(draft, {}, { locale, cardLabel: id => exchangeSourceLabel(locale, id) })
      const row = screen.getByTestId('harvest-feed-option-CWM095_MountainCave-ex0')
      expect(row.querySelector('.exchange-name')?.textContent).toBe(name)
      expect(row.textContent).not.toContain(other)
      unmount()
    }
  })
})
