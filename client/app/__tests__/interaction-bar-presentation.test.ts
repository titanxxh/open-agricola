import { beforeAll, describe, expect, it, vi } from 'vitest'

import {
  buildInteractionBarModel,
  buildInteractionBarActions,
  type InteractionBarPresentationInput,
} from '../interaction-bar-presentation'
import type { ActionChoiceOption } from '../../../shared/contract/types'
import { loadCardsManifest } from '../../services/card-meta'
import { cardsManifestFixture } from '../../__tests__/cards-manifest-fixture'

const noop = () => {}

it('localizes unnamed and default-named players in switch prompts', () => {
  const input = baseInput()
  input.locale = 'zh'
  input.pending.playerSwitch = { fromPlayerIndex: 0, toPlayerIndex: 1 }
  for (const names of [[], ['玩家 1', '玩家 2']]) {
    input.playerNames = names
    expect(buildInteractionBarModel(input).body).toMatchObject({
      kind: 'playerSwitch', title: { params: { player: '玩家 2' } },
    })
  }
  input.playerNames = ['Alice', 'Player 6']
  expect(buildInteractionBarModel(input).body).toMatchObject({
    kind: 'playerSwitch', title: { params: { player: 'Player 6' } },
  })
})

it('explains watered breeding while animals are rearranged in an Irrigation game', () => {
  const subtitle = (breedsWithWater?: boolean) => {
    const input = baseInput()
    input.pending.animalReorg = { playerIndex: 0, spaceId: '', breedsWithWater }
    return buildInteractionBarModel(input).body
  }
  expect(subtitle()).toMatchObject({ subtitle: { key: 'ui.interactionReorgAnimalsSubtitle' } })
  expect(subtitle(true)).toMatchObject({ subtitle: { key: 'ui.interactionReorgWateredBreedingSubtitle' } })
})

beforeAll(async () => {
  await loadCardsManifest(cardsManifestFixture({
    B126_Carpenter: {
      meta: { id: 'B126_Carpenter', name: 'Carpenter', deck: 'B', number: 126, type: 'occupation' },
      module: '',
      reaches: [],
    },
  }))
})

const baseInput = (): InteractionBarPresentationInput => ({
  locale: 'en',
  playerNames: ['P1', 'P2'],
  isInteractive: true,
  pending: {
    animalReorg: null,
    choice: null,
    engineBlocked: null,
    nextPlayerIndex: null,
    playerSwitch: null,
    harvestFeedPlayerName: null,
    heating: null,
    resourceQuantitySelect: null,
    resourceBatchExchangeSelect: null,
    suppressChoiceOptions: false,
  },
  farm: {
    pendingRoomTilesLength: 0,
    maxRoomSelections: 0,
    pendingFenceEdgesLength: 0,
    pendingCanalEdgesLength: 0,
    maxCanalSelections: 0,
    minCanalSelections: 1,
    pendingStableTilesLength: 0,
    maxStableSelections: 0,
    pendingSpecialStableSelected: false,
    pendingSowSelectionsLength: 0,
    pendingPositionSelectionsLength: 0,
    maxPositionSelections: 0,
    hasPendingPlowSelection: false,
    errors: {
      fence: '',
      canal: '',
      room: '',
      stable: '',
      plow: '',
      sow: '',
    },
    selecting: {
      fences: false,
      canals: false,
      rooms: false,
      stables: false,
      plow: false,
      sow: false,
    },
    fence: {
      canBuildPalisades: false,
      placementMode: 'fence',
    },
  },
  animalReorg: {
    state: null,
    remaining: null,
    hasOverflow: false,
  },
  controls: {
    canUndoStep: false,
    canUndoAction: false,
    historyLength: 0,
    hasActionStartSnapshot: false,
    anytimeActions: [],
  },
})

describe('Interaction Bar Presentation', () => {
  it('shows the named card carried by choice prompt params', () => {
    const input = baseInput()
    input.pending.choice = {
      promptKey: 'cards.B003_Moonshine.choice',
      promptParams: { cardId: 'B126_Carpenter' },
      options: [{ value: 'play', labelKey: 'cards.B003_Moonshine.choicePlay' }],
      playerIndex: 0,
      spaceId: 'meeting-place',
    }

    expect(buildInteractionBarModel(input).choice?.title).toEqual({
      key: 'cards.B003_Moonshine.choice',
      params: { cardId: 'B126_Carpenter', card: 'Carpenter' },
    })
  })

  it('names the prompted card in the trigger subtitle and lets an empty bonus selection confirm', () => {
    const input = baseInput()
    input.pending.choice = {
      promptKey: 'ui.interactionSelection',
      promptParams: { minSelections: 0, maxSelections: 1, triggerCardId: 'B126_Carpenter' },
      options: [{ value: 'confirm', labelKey: 'ui.interactionSelectionConfirm' }],
      playerIndex: 0,
      spaceId: 'grain-utilization',
      sourceCard: 'E026_Sundial',
    }

    const model = buildInteractionBarModel(input)
    expect(model.choice?.triggerSubtitle).toEqual({
      key: 'ui.interactionTriggeredByCard', params: { card: 'Carpenter' },
    })
    expect(model.choice?.visibleOptions.find((option) => option.option.value === 'confirm')?.disabled).toBe(false)
  })

  it('builds a compact model and action set for rendering', () => {
    const confirmHeating = vi.fn()
    const input = baseInput()
    input.pending.heating = {
      playerName: 'P1',
      required: 2,
    }

    const model = buildInteractionBarModel(input)
    const actions = buildInteractionBarActions({
      resolveChoice: noop,
      confirmNextPlayer: noop,
      confirmPlayerSwitch: noop,
      confirmHarvestFeed: noop,
      confirmHeating,
      undoStep: noop,
      undoAction: noop,
      showScoring: noop,
      takeAnytimeAction: noop,
      confirmAnimalReorg: noop,
      cancelAnimalDiscardPrompt: noop,
    })

    expect(model.pending.heating?.playerName).toBe('P1')
    expect(model.farm.errors.fence).toBe('')
    expect(model.controls.canUndoStep).toBe(false)

    actions.confirmHeating()
    expect(confirmHeating).toHaveBeenCalledWith()
  })

  it('derives body priority before rendering', () => {
    const input = baseInput()
    input.pending.heating = {
      playerName: 'P1',
      required: 2,
    }
    input.pending.harvestFeedPlayerName = 'P2'
    expect(buildInteractionBarModel(input).body.kind).toBe('heating')

    input.pending.resourceQuantitySelect = {
      availableByResource: { wood: 1 },
      onConfirm: noop,
      onCancel: noop,
    }
    expect(buildInteractionBarModel(input).body.kind).toBe('resourceQuantitySelect')

    input.pending.resourceBatchExchangeSelect = {
      discardAvailableByResource: { wood: 1 },
      receiveResources: ['food'],
      maxTotal: 1,
      onConfirm: noop,
      onCancel: noop,
    }
    expect(buildInteractionBarModel(input).body.kind).toBe('resourceBatchExchangeSelect')

    input.pending.animalReorg = { playerIndex: 0, spaceId: 'space' }
    expect(buildInteractionBarModel(input).body.kind).toBe('animalReorg')
  })

  it('derives visible choice options and confirm disabled states', () => {
    const cancel: ActionChoiceOption = { value: 'cancel', labelKey: 'ui.interactionCancelButton' }
    const confirm: ActionChoiceOption = { value: 'confirm', labelKey: 'ui.interactionConfirmButton' }
    const input = baseInput()
    input.pending.choice = {
      promptKey: 'ui.interactionPlowSelect',
      options: [cancel, confirm],
      playerIndex: 0,
      spaceId: 'space',
    }

    input.farm.hasPendingPlowSelection = false
    let model = buildInteractionBarModel(input)
    expect(model.choice?.visibleOptions.map((entry) => entry.option.value)).toEqual(['confirm'])
    expect(model.choice?.visibleOptions.find((entry) => entry.option.value === 'confirm')?.disabled).toBe(true)

    input.farm.hasPendingPlowSelection = true
    model = buildInteractionBarModel(input)
    expect(model.choice?.visibleOptions.map((entry) => entry.option.value)).toEqual(['confirm'])
    expect(model.choice?.visibleOptions[0]?.disabled).toBe(false)

    input.pending.choice.promptKey = 'ui.interactionSelection'
    input.pending.choice.promptParams = { minSelections: 0, maxSelections: 1 }
    input.farm.pendingPositionSelectionsLength = 0
    model = buildInteractionBarModel(input)
    expect(model.choice?.visibleOptions.find((entry) => entry.option.value === 'confirm')?.disabled).toBe(false)

    input.pending.choice.promptKey = 'ui.interactionFenceSelect'
    input.pending.choice.promptParams = undefined
    input.farm.pendingFenceEdgesLength = 1
    input.farm.selecting.fences = true
    input.farm.fence.borrowedSources = {
      donors: [],
      selectedPlayerId: null,
      onSelect: noop,
      hasMissingSources: true,
    }
    model = buildInteractionBarModel(input)
    expect(model.choice?.visibleOptions.find((entry) => entry.option.value === 'confirm')?.disabled).toBe(true)
  })

  it.each([
    ['ui.interactionCanalSelect', 1],
    ['ui.interactionCanalRemoveSelect', 1],
    ['ui.interactionCanalReplaceSelect', 3],
  ])('%s can be confirmed from %i canals on', (promptKey, minimum) => {
    const input = baseInput()
    input.pending.choice = {
      promptKey, options: [{ value: 'confirm', labelKey: 'ui.interactionCanalConfirm' }], playerIndex: 0, spaceId: 'space',
    }
    input.farm.selecting.canals = true
    input.farm.minCanalSelections = minimum
    input.farm.maxCanalSelections = 3
    const isDisabled = (selected: number) => {
      input.farm.pendingCanalEdgesLength = selected
      return buildInteractionBarModel(input).choice?.visibleOptions.find(({ option }) => option.value === 'confirm')?.disabled
    }
    expect([isDisabled(minimum - 1), isDisabled(minimum)]).toEqual([true, false])
  })

  it('covers farm selection enabled and disabled decisions in the model', () => {
    const confirm: ActionChoiceOption = { value: 'confirm', labelKey: 'ui.interactionConfirmButton' }
    const input = baseInput()
    input.pending.choice = {
      promptKey: 'ui.interactionRoomSelect',
      options: [confirm],
      playerIndex: 0,
      spaceId: 'space',
    }

    let model = buildInteractionBarModel(input)
    expect(model.choice?.visibleOptions[0]?.disabled).toBe(true)

    input.farm.pendingRoomTilesLength = 1
    input.farm.maxRoomSelections = undefined
    model = buildInteractionBarModel(input)
    expect(model.choice?.visibleOptions[0]?.disabled).toBe(false)
    expect(model.choice?.subtitles).toEqual([{ text: 'Selected quantity 1' }])
    input.farm.maxRoomSelections = 1
    expect(buildInteractionBarModel(input).choice?.subtitles).toEqual([
      { key: 'ui.interactionRoomSelectSubtitle', params: { selected: 1, max: 1 } },
    ])

    input.pending.choice.promptKey = 'ui.interactionStableSelect'
    input.farm.pendingRoomTilesLength = 0
    input.farm.pendingStableTilesLength = 0
    input.farm.pendingSpecialStableSelected = false
    model = buildInteractionBarModel(input)
    expect(model.choice?.visibleOptions[0]?.disabled).toBe(true)

    input.farm.pendingSpecialStableSelected = true
    model = buildInteractionBarModel(input)
    expect(model.choice?.visibleOptions[0]?.disabled).toBe(false)

    input.pending.choice.promptKey = 'ui.interactionSowSelect'
    input.farm.pendingSpecialStableSelected = false
    input.farm.pendingSowSelectionsLength = 0
    model = buildInteractionBarModel(input)
    expect(model.choice?.visibleOptions[0]?.disabled).toBe(true)

    input.farm.pendingSowSelectionsLength = 1
    model = buildInteractionBarModel(input)
    expect(model.choice?.visibleOptions[0]?.disabled).toBe(false)

    input.pending.choice.promptKey = 'ui.interactionSelection'
    input.pending.choice.promptParams = { minSelections: 1, maxSelections: 2 }
    input.farm.pendingPositionSelectionsLength = 0
    model = buildInteractionBarModel(input)
    expect(model.choice?.visibleOptions[0]?.disabled).toBe(true)
  })

  it('derives choice titles, subtitles, hints, errors, and suppressed option visibility', () => {
    const input = baseInput()
    input.pending.choice = {
      promptKey: 'ui.interactionStableSelect',
      promptParams: { hintKey: 'ui.interactionSpecialStableHint' },
      options: [{ value: 'confirm', labelKey: 'ui.interactionConfirmButton' }],
      playerIndex: 0,
      spaceId: 'space',
    }
    input.farm.pendingSpecialStableSelected = true
    input.farm.pendingStableTilesLength = 0
    input.farm.maxStableSelections = 2
    input.farm.selecting.stables = true
    input.farm.errors.stable = 'bad stable'

    let model = buildInteractionBarModel(input)
    expect(model.choice?.title.key).toBe('ui.interactionStableSelect')
    expect(model.choice?.hint?.key).toBe('ui.interactionSpecialStableHint')
    expect(model.choice?.subtitles).toEqual([
      { key: 'ui.interactionStableSelectSubtitle', params: { selected: 1, max: '2+' } },
      { key: 'ui.interactionSpecialStableHint', className: 'interaction-farmhand-hint' },
    ])
    expect(model.choice?.errors).toEqual([{ text: 'bad stable' }])
    expect(model.choice?.showOptions).toBe(true)

    input.pending.suppressChoiceOptions = true
    model = buildInteractionBarModel(input)
    expect(model.choice?.showOptions).toBe(false)
  })

  it('represents non-choice body states and top controls in the model', () => {
    const input = baseInput()
    input.controls.canUndoStep = true
    input.controls.canUndoAction = true
    input.controls.historyLength = 2
    input.controls.hasActionStartSnapshot = true
    input.controls.anytimeActions = [{ id: 'anytime-test', labelKey: 'ui.interactionConfirmSwitch' }]
    let model = buildInteractionBarModel(input)
    expect(model.body.kind).toBe('none')
    expect(model.controls).toMatchObject({
      canUndoStep: true,
      canUndoAction: true,
      historyLength: 2,
      hasActionStartSnapshot: true,
    })
    expect(model.controls.anytimeActions).toHaveLength(1)

    input.pending.animalReorg = { playerIndex: 0, spaceId: 'space' }
    model = buildInteractionBarModel(input)
    expect(model.body).toMatchObject({
      kind: 'animalReorg',
      title: { key: 'ui.interactionReorgAnimalsTitle' },
    })

    input.pending.animalReorg = null
    input.pending.resourceQuantitySelect = {
      availableByResource: { wood: 1 },
      onConfirm: noop,
      onCancel: noop,
    }
    model = buildInteractionBarModel(input)
    expect(model.body.kind).toBe('resourceQuantitySelect')

    input.pending.resourceQuantitySelect = null
    input.pending.resourceBatchExchangeSelect = {
      discardAvailableByResource: { wood: 1 },
      receiveResources: ['food'],
      maxTotal: 1,
      onConfirm: noop,
      onCancel: noop,
    }
    model = buildInteractionBarModel(input)
    expect(model.body.kind).toBe('resourceBatchExchangeSelect')

    input.pending.resourceBatchExchangeSelect = null
    input.pending.heating = {
      playerName: 'P1',
      required: 2,
    }
    model = buildInteractionBarModel(input)
    expect(model.body).toMatchObject({
      kind: 'heating',
      title: { key: 'ui.harvestHeatingTitle' },
      subtitle: { key: 'ui.harvestHeatingSubtitle', params: { player: 'P1', count: 2 } },
    })

    input.pending.heating = null
    input.pending.harvestFeedPlayerName = 'P2'
    model = buildInteractionBarModel(input)
    expect(model.body).toMatchObject({
      kind: 'harvestFeed',
      title: { key: 'ui.harvestFeedTitle' },
      subtitle: { text: 'P2' },
    })

    input.pending.harvestFeedPlayerName = null
    input.isInteractive = false
    model = buildInteractionBarModel(input)
    expect(model.body).toMatchObject({
      kind: 'waiting',
      title: { key: 'ui.statusWaiting' },
    })
  })
})
