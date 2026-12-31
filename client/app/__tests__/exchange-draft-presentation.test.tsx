// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { emptyResources } from '../../../shared/contract/state-constants'
import type { ActionChoiceOption, CardProvidedPaymentResourceProvider, PlayerState, Resource } from '../../../shared/contract/types'
import type { InteractionPresentationPlan } from '../interaction-presentation'
import { useExchangeDraftPresentation } from '../exchange-draft-presentation'

vi.mock('../../services/card-meta', () => ({
  getCardMeta: (id: string) => ({
    C059_SchnappsDistillery: {
      exchanges: [{ from: { vegetable: 1 }, to: { food: 5 }, max: 1, triggers: ['harvest'] }],
    },
    C105_BasketCarrier: {
      exchanges: [{ from: { food: 2 }, to: { wood: 1, reed: 1, grain: 1 }, max: 1, triggers: ['harvest'] }],
    },
    C109_SchnappsDistiller: {
      exchanges: [{ from: { vegetable: 1 }, to: { food: 5 }, max: 1, triggers: ['harvest'] }],
    },
    Major_Fireplace1: {
      exchanges: [{ from: { sheep: 1 }, to: { food: 2 }, triggers: ['anytime'] }],
    },
    B104_SheepWalker: {
      exchanges: [{ from: { sheep: 1 }, to: { stone: 1 }, triggers: ['anytime'], fromFarmyard: true }],
    },
  })[id],
}))

const mkPlayer = (overrides: Partial<PlayerState> = {}): PlayerState =>
  ({
    id: 'p1',
    name: 'P1',
    color: 'red',
    resources: { ...emptyResources },
    workers: [],
    rooms: 2,
    houseType: 'wood',
    fields: [],
    roomTiles: [],
    stableTiles: [],
    improvements: [],
    minorHand: [],
    minorPlayed: [],
    occupationHand: [],
    occupationPlayed: [],
    extraOccupationsFromCards: [],
    playedCards: [],
    houseAnimals: {},
    stableAnimals: {},
    pastures: [],
    fenceSegments: [],
    majorEffects: { wellRounds: 0 },
    startPlayer: false,
    activeModifiers: [],
    cardStates: {},
    stats: {} as PlayerState['stats'],
    ...overrides,
  }) as PlayerState

const tradeOption = (
  value: string,
  sourceCard: string,
  resourcesPaid: Record<string, number>,
  resourcesGained: Record<string, number>,
): ActionChoiceOption => ({
  value,
  labelKey: value,
  sourceCard,
  effectPreview: {
    kind: 'resourceExchange',
    resourcesPaid,
    resourcesGained,
  },
})

describe('useExchangeDraftPresentation', () => {
  it('does not reopen the exchange center for scoring choices using the same prompt', () => {
    const pendingChoice = {
      promptKey: 'ui.interactionExchangeChoice', playerIndex: 0, spaceId: '__stage:onBeforeEndGame',
      options: [{ value: 'C099_GardenDesigner:food:0:score:0', labelKey: 'ui.interactionResourceExchange' }],
    }
    const { result } = renderHook(() => useExchangeDraftPresentation({
      state: { players: [mkPlayer()] }, pendingChoice,
      interactionPresentationPlan: { kind: 'choice-bar', pendingChoice, suppressChoiceOptions: false },
      locale: 'en', cardLabel: id => id, getCardMeta: () => undefined,
    }))
    expect(result.current.anytime.isActive).toBe(false)
    expect(result.current.anytime.options).toEqual([])
  })

  it('uses shared counters for heating and updates fuel payment and sickness after wood conversion', () => {
    const player = mkPlayer({ resources: { ...emptyResources, wood: 2, fuel: 1 } })
    const { result } = renderHook(() => useExchangeDraftPresentation({
      state: { players: [player] }, pendingChoice: null,
      interactionPresentationPlan: {
        kind: 'heating', playerIndex: 0, playerId: 'p1', required: 2, requiredWithWoodConversion: 2,
        maxNewSickWorkers: 2, placedAnimals: {}, exchangeCatalog: [
          { sourceId: '__basic__', exchangeIndex: 2, from: { wood: 1 }, to: { fuel: 1 } },
        ],
      }, locale: 'en', cardLabel: id => id, getCardMeta: () => undefined,
    }))
    expect(result.current.harvest.heating).toMatchObject({ fuelUsed: 1, sickWorkers: 1 })
    act(() => result.current.harvest.updateCount('__basic__-ex2', 1))
    expect(result.current.harvest.heating).toMatchObject({ fuelUsed: 2, sickWorkers: 0 })
    expect(result.current.harvest.selections).toEqual([expect.objectContaining({ sourceId: '__basic__', exchangeIndex: 2, count: 1 })])
    act(() => result.current.harvest.heating?.updatePayment(-1))
    expect(result.current.harvest.heating).toMatchObject({ fuelUsed: 1, sickWorkers: 1 })
    act(() => result.current.harvest.reset())
    expect(result.current.harvest.heating).toMatchObject({ fuelUsed: 1, sickWorkers: 1 })
    expect(result.current.harvest.selections).toEqual([])
  })

  const heatingSource = (cardId: string, resource: 'fuel' | 'wood', available: number): CardProvidedPaymentResourceProvider => ({
    key: `${cardId}:${resource}`, sourceCard: cardId, available,
    covers: [{ resource: 'fuel', costAmount: 1, paymentAmount: 1 }],
    consume: { type: 'cardCounter', playerId: 'p1', cardId, resource },
  })
  const renderHeating = (resources: Partial<Resource>, requiredWithWoodConversion: number, paymentResourceProviders: CardProvidedPaymentResourceProvider[]) =>
    renderHook(() => useExchangeDraftPresentation({
      state: {
        players: [mkPlayer({ resources: { ...emptyResources, ...resources } })],
        actionSpaces: [{ id: 'forest', nameKey: 'actions.forest.name' }, { id: 'major-improvement', nameKey: 'actions.improvement.name' }],
      }, pendingChoice: null,
      interactionPresentationPlan: {
        kind: 'heating', playerIndex: 0, playerId: 'p1', required: 3, requiredWithWoodConversion, paymentResourceProviders,
        maxNewSickWorkers: 2, placedAnimals: {}, exchangeCatalog: [
          { sourceId: '__basic__', exchangeIndex: 2, from: { wood: 1 }, to: { fuel: 1 } },
        ],
      }, locale: 'en', cardLabel: id => id, getCardMeta: () => undefined,
    }))

  it('pays the heating from the supply first and lets the player choose how much each card pays', () => {
    const { result } = renderHeating({ wood: 1, fuel: 1 }, 3, [heatingSource('Peat', 'fuel', 2), heatingSource('Logs', 'wood', 3)])
    const change = (update: (heating: NonNullable<typeof result.current.harvest.heating>) => void) => act(() => update(result.current.harvest.heating!))
    const expectPayment = (fuelUsed: number, peat: number, logs: number, missing: number) =>
      expect(result.current.harvest.heating).toMatchObject({ missing, sickWorkers: missing,
        payment: { fuelUsed, providerPayments: { 'Peat:fuel': peat, 'Logs:wood': logs } } })
    expectPayment(1, 2, 0, 0)
    act(() => result.current.harvest.updateCount('__basic__-ex2', 1))
    expectPayment(2, 1, 0, 0)
    change(heating => heating.updatePayment(-2))
    expectPayment(1, 1, 0, 1)
    change(heating => heating.updateCardPayment('Logs:wood', 5))
    expectPayment(1, 1, 1, 0)
    change(heating => heating.updateCardPayment('Peat:fuel', -9))
    expectPayment(1, 0, 1, 1)
    change(heating => heating.updateCardPayment('Logs:wood', 5))
    expectPayment(1, 0, 2, 0)
    expect(result.current.harvest.heating).toMatchObject({ maximum: 1, cardPayments: [{ key: 'Peat:fuel', maximum: 0 }, { key: 'Logs:wood', maximum: 2 }] })
    act(() => result.current.harvest.reset())
    expectPayment(1, 2, 0, 0)
  })

  it('tells the goods and the place of each source, also when one card opens several stocks', () => {
    const logs = heatingSource('Depot', 'wood', 1)
    const { result } = renderHeating({}, 3, [
      { ...logs, key: 'Depot:logs' },
      { ...logs, key: 'Depot:trees', consume: { type: 'actionSpace', spaceId: 'forest', resource: 'wood' } },
      { ...logs, key: 'Depot:oven', consume: { type: 'actionSpace', spaceId: 'major-improvement', resource: 'fuel' } },
    ])
    expect(result.current.harvest.heating?.cardPayments).toEqual([
      { key: 'Depot:logs', resource: 'wood', source: 'Depot', paid: 1, maximum: 1 },
      { key: 'Depot:trees', resource: 'wood', source: 'Forest', paid: 1, maximum: 1 },
      { key: 'Depot:oven', resource: 'fuel', source: 'Improvement', paid: 1, maximum: 1 },
    ])
  })

  it('lowers what the cards can pay when burnt wood lowers the demand', () => {
    const { result } = renderHeating({ wood: 1 }, 2, [heatingSource('Peat', 'fuel', 5)])
    expect(result.current.harvest.heating).toMatchObject({ required: 3, fuelUsed: 0, missing: 0, cardPayments: [{ paid: 3, maximum: 3 }] })
    act(() => result.current.harvest.updateCount('__basic__-ex2', 1))
    expect(result.current.harvest.heating).toMatchObject({ required: 2, fuelUsed: 1, missing: 0, cardPayments: [{ paid: 1, maximum: 1 }] })
  })

  const renderAnytime = (player: PlayerState, options: ActionChoiceOption[]) => {
    const pendingChoice = { promptKey: 'ui.interactionExchangeChoice', options, playerIndex: 0, spaceId: 'test' }
    return renderHook(() => useExchangeDraftPresentation({
      state: { players: [player] }, pendingChoice,
      interactionPresentationPlan: { kind: 'exchange-center', pendingChoice },
      locale: 'en', cardLabel: id => id, getCardMeta: () => undefined,
    }))
  }

  it('shows the resources left after the selected anytime exchanges', () => {
    const player = mkPlayer({ resources: { ...emptyResources, food: 1, grain: 4, sheep: 1 } })
    const { result } = renderAnytime(player, [
      tradeOption('trade:0:4', '__basic__', { grain: 4 }, { food: 4 }),
      tradeOption('trade:1:1', 'Major_Fireplace1', { sheep: 1 }, { food: 2 }),
    ])
    expect(result.current.anytime.summary).toMatchObject({ food: 1, grain: 4, sheep: 1 })
    expect(result.current.anytime.hasSummary).toBe(true)
    expect(result.current.anytime.hasSelection).toBe(false)
    act(() => result.current.anytime.updateCount('__basic__-trade0', 1))
    expect(result.current.anytime.summary).toMatchObject({ food: 2, grain: 3, sheep: 1 })
    act(() => result.current.anytime.updateCount('__basic__-trade0', 1))
    act(() => result.current.anytime.updateCount('Major_Fireplace1-trade1', 1))
    expect(result.current.anytime.summary).toMatchObject({ food: 5, grain: 2, sheep: 0 })
    act(() => result.current.anytime.updateCount('__basic__-trade0', -2))
    expect(result.current.anytime.summary).toMatchObject({ food: 3, grain: 4, sheep: 0 })
  })

  it('shows the fuel available for heating after wood conversion without counting it twice', () => {
    const player = mkPlayer({ resources: { ...emptyResources, wood: 2, fuel: 1, food: 3 } })
    const { result } = renderHook(() => useExchangeDraftPresentation({
      state: { players: [player] }, pendingChoice: null,
      interactionPresentationPlan: {
        kind: 'heating', playerIndex: 0, playerId: 'p1', required: 2, requiredWithWoodConversion: 2,
        maxNewSickWorkers: 2, placedAnimals: {}, exchangeCatalog: [
          { sourceId: '__basic__', exchangeIndex: 2, from: { wood: 1 }, to: { fuel: 1 } },
        ],
      }, locale: 'en', cardLabel: id => id, getCardMeta: () => undefined,
    }))
    expect(result.current.harvest.summary).toMatchObject({ wood: 2, fuel: 1, food: 3 })
    act(() => result.current.harvest.updateCount('__basic__-ex2', 1))
    expect(result.current.harvest.summary).toMatchObject({ wood: 1, fuel: 2, food: 3 })
    expect(result.current.harvest.heating).toMatchObject({ fuelUsed: 2, maximum: 2 })
  })

  it('includes food received during a nested trade when returning to feeding', () => {
    const player = mkPlayer({ resources: { ...emptyResources, food: 2 } })
    const { result } = renderHook(() => useExchangeDraftPresentation({
      state: { players: [player] }, pendingChoice: null,
      interactionPresentationPlan: { kind: 'harvest-feed', playerIndex: 0, remaining: 3, foodUsed: 1 },
      locale: 'en', cardLabel: (id: string) => id, getCardMeta: () => undefined,
    }))
    expect(result.current.harvest.begging).toBe(1)
    expect(result.current.harvest.convertedFood).toBe(2)
  })

  it('updates farmyard-only limits in the selected feeding order', () => {
    const player = mkPlayer({
      resources: { ...emptyResources, sheep: 2 },
      improvements: ['Major_Fireplace1'],
      occupationPlayed: ['B104_SheepWalker'],
    })
    const { result } = renderHook(() => useExchangeDraftPresentation({
      state: { players: [player] },
      pendingChoice: null,
      interactionPresentationPlan: {
        kind: 'harvest-feed', playerIndex: 0, remaining: 2, foodUsed: 0,
        placedAnimals: { sheep: 1 }, maxTradeTimesBySourceId: { B104_SheepWalker: 1 },
      },
      locale: 'en',
      cardLabel: (id: string) => id,
      getCardMeta: () => undefined,
    }))
    act(() => result.current.harvest.updateCount('Major_Fireplace1-ex0', 1))
    act(() => result.current.harvest.updateCount('B104_SheepWalker-ex0', 1))
    expect(result.current.harvest.selections.map((selection) => selection.sourceId)).toEqual(['Major_Fireplace1'])
    act(() => result.current.harvest.reset())
    act(() => result.current.harvest.updateCount('B104_SheepWalker-ex0', 1))
    act(() => result.current.harvest.updateCount('Major_Fireplace1-ex0', 1))
    expect(result.current.harvest.selections.map((selection) => selection.sourceId)).toEqual(['B104_SheepWalker', 'Major_Fireplace1'])
  })

  it('limits and summarizes bake recipes by every good they pay', () => {
    const player = mkPlayer({ resources: { ...emptyResources, grain: 2, reed: 1 } })
    const options: ActionChoiceOption[] = [
      { value: 'Major_Fireplace1', labelKey: 'Major_Fireplace1', quantityLimit: 2, effectPreview: { kind: 'resourceExchange', resourcesPaid: { grain: 1 }, resourcesGained: { food: 2 } } },
      { value: 'G061_PaperOven', labelKey: 'G061_PaperOven', quantityLimit: 1, effectPreview: { kind: 'resourceExchange', resourcesPaid: { reed: 1, grain: 1 }, resourcesGained: { food: 6 } } },
    ]
    const pendingChoice = { promptKey: 'ui.interactionBakeBreadChoice', options, playerIndex: 0, spaceId: 'test' }
    const { result } = renderHook(() => useExchangeDraftPresentation({
      state: { players: [player] },
      pendingChoice,
      interactionPresentationPlan: { kind: 'choice-bar', suppressChoiceOptions: false, pendingChoice },
      locale: 'en',
      cardLabel: (id: string) => id,
      getCardMeta: () => undefined,
    }))

    expect(result.current.bake.summary).toMatchObject({ grain: 2, reed: 1, food: 0 })
    act(() => result.current.bake.updateCount('G061_PaperOven', 1))
    expect(result.current.bake.summary).toMatchObject({ grain: 1, reed: 0, food: 6 })
    expect(result.current.bake.limitById).toEqual({ Major_Fireplace1: 1, G061_PaperOven: 1 })
    act(() => result.current.bake.updateCount('Major_Fireplace1', 2))
    expect(result.current.bake.counts).toEqual({ G061_PaperOven: 1, Major_Fireplace1: 1 })
    expect(result.current.bake.summary).toMatchObject({ grain: 0, reed: 0, food: 8 })
    expect(result.current.bake.choice).toBe('bulk:Major_Fireplace1=1,G061_PaperOven=1')
  })

  it('owns bake, anytime exchange, and harvest feed draft counts and payloads', () => {
    const player = mkPlayer({
      resources: { ...emptyResources, grain: 3, vegetable: 1, boar: 2 },
      improvements: ['Major_CookingHearth1'],
      minorPlayed: ['C059_SchnappsDistillery'],
      occupationPlayed: ['C105_BasketCarrier'],
    })
    const state = { players: [player] }
    const cardLabel = (id: string) => id
    const getMeta = (id: string) =>
      id === 'Major_CookingHearth1'
        ? {
            exchanges: [
              { from: { boar: 1 }, to: { food: 3 }, triggers: ['anytime'] },
            ],
          }
        : undefined

    const { result, rerender } = renderHook(
      ({ plan, options }: { plan: InteractionPresentationPlan; options: ActionChoiceOption[] }) =>
        useExchangeDraftPresentation({
          state,
          pendingChoice: {
            promptKey: plan.kind === 'harvest-feed' ? undefined : plan.pendingChoice.promptKey,
            options,
            playerIndex: 0,
            spaceId: 'test',
          },
          interactionPresentationPlan: plan,
          locale: 'en',
          cardLabel,
          getCardMeta: getMeta,
        }),
      {
        initialProps: {
          plan: {
            kind: 'choice-bar',
            suppressChoiceOptions: false,
            pendingChoice: {
              promptKey: 'ui.interactionBakeBreadChoice',
              options: [
                { value: 'Major_Fireplace1', labelKey: 'Major_Fireplace1', quantityLimit: 3, effectPreview: { kind: 'resourceExchange', resourcesPaid: { grain: 1 }, resourcesGained: { food: 2 } } },
                { value: 'Major_ClayOven', labelKey: 'Major_ClayOven', quantityLimit: 1, effectPreview: { kind: 'resourceExchange', resourcesPaid: { grain: 1 }, resourcesGained: { food: 5 } } },
              ],
              playerIndex: 0,
              spaceId: 'test',
            },
          } satisfies InteractionPresentationPlan,
          options: [
            { value: 'Major_Fireplace1', labelKey: 'Major_Fireplace1', quantityLimit: 3, effectPreview: { kind: 'resourceExchange', resourcesPaid: { grain: 1 }, resourcesGained: { food: 2 } } },
            { value: 'Major_ClayOven', labelKey: 'Major_ClayOven', quantityLimit: 1, effectPreview: { kind: 'resourceExchange', resourcesPaid: { grain: 1 }, resourcesGained: { food: 5 } } },
          ],
        },
      },
    )

    expect(result.current.anytime.isActive).toBe(false)
    act(() => result.current.bake.updateCount('Major_Fireplace1', 2))
    expect(result.current.bake.choice).toBe('bulk:Major_Fireplace1=2')
    expect(result.current.bake.summary.food).toBe(4)
    expect(result.current.bake.summary.grain).toBe(1)

    act(() => {
      rerender({
        plan: {
          kind: 'exchange-center',
          pendingChoice: {
            promptKey: 'ui.interactionExchangeChoice',
            options: [
              tradeOption('trade:1:2', 'Major_CookingHearth1', { boar: 2 }, { food: 6 }),
            ],
            playerIndex: 0,
            spaceId: 'test',
          },
        },
        options: [
          tradeOption('trade:1:2', 'Major_CookingHearth1', { boar: 2 }, { food: 6 }),
        ],
      })
    })

    act(() => result.current.anytime.updateCount('Major_CookingHearth1-ex0', 3))
    expect(result.current.anytime.counts['Major_CookingHearth1-ex0']).toBe(2)
    expect(result.current.anytime.choice).toBe('bulk:1=2')
    expect(result.current.anytime.summary).toMatchObject({ food: 6, boar: 0, grain: 3, vegetable: 1 })

    player.resources.food = 2
    act(() => {
      rerender({
        plan: {
          kind: 'harvest-feed',
          playerIndex: 0,
          remaining: 3,
          foodUsed: 1,
        },
        options: [],
      })
    })

    act(() => result.current.harvest.updateCount('__basic__-ex0', 2))
    expect(result.current.harvest.selections).toEqual([
      {
        count: 2,
        sourceName: 'Basic conversion',
        sourceId: '__basic__',
        exchangeIndex: 0,
        from: { grain: 1 },
        to: { food: 1 },
      },
    ])
    expect(result.current.harvest.summary.food).toBe(4)
    expect(result.current.harvest.summary.grain).toBe(2)
    expect(result.current.harvest.begging).toBe(0)

    act(() => result.current.harvest.reset())
    act(() => result.current.harvest.updateCount('C059_SchnappsDistillery-ex0', 1))
    act(() => result.current.harvest.updateCount('C105_BasketCarrier-ex0', 1))
    expect(result.current.harvest.convertedFood).toBe(3)
    expect(result.current.harvest.begging).toBe(0)
    expect(result.current.harvest.summary.food).toBe(6)

    act(() => result.current.harvest.reset())
    act(() => {
      rerender({
        plan: {
          kind: 'harvest-feed',
          playerIndex: 0,
          remaining: 0,
          foodUsed: 0,
        },
        options: [],
      })
    })
    act(() => result.current.harvest.updateCount('C105_BasketCarrier-ex0', 1))
    expect(result.current.harvest.convertedFood).toBe(0)
    expect(result.current.harvest.begging).toBe(0)

    act(() => result.current.reset())
    expect(result.current.bake.counts).toEqual({})
    expect(result.current.anytime.counts).toEqual({})
    expect(result.current.harvest.counts['__basic__-ex0']).toBe(0)
    expect(Object.values(result.current.harvest.counts).every((count) => count === 0)).toBe(true)
  })

  it('submits harvest exchanges in the order selected by the player', () => {
    const player = mkPlayer({
      resources: { ...emptyResources, vegetable: 1 },
      occupationPlayed: ['C105_BasketCarrier', 'C109_SchnappsDistiller'],
    })
    const { result } = renderHook(() => useExchangeDraftPresentation({
      state: { players: [player] },
      pendingChoice: { promptKey: undefined, options: [], playerIndex: 0, spaceId: 'test' },
      interactionPresentationPlan: {
        kind: 'harvest-feed',
        playerIndex: 0,
        remaining: 4,
        foodUsed: 0,
      },
      locale: 'en',
      cardLabel: (id) => id,
      getCardMeta: () => undefined,
    }))

    act(() => result.current.harvest.updateCount('C109_SchnappsDistiller-ex0', 1))
    act(() => result.current.harvest.updateCount('C105_BasketCarrier-ex0', 1))

    expect(result.current.harvest.counts['C105_BasketCarrier-ex0']).toBe(1)
    expect(result.current.harvest.selections.map((selection) => selection.sourceId)).toEqual([
      'C109_SchnappsDistiller',
      'C105_BasketCarrier',
    ])

    act(() => result.current.harvest.updateCount('C109_SchnappsDistiller-ex0', -1))
    expect(result.current.harvest.counts['C109_SchnappsDistiller-ex0']).toBe(1)
    expect(result.current.harvest.counts['C105_BasketCarrier-ex0']).toBe(1)
  })
})
