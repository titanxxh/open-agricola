import { describe, expect, it } from 'vitest'
import {
  assertEventSizeUnderLimit,
  assertGameEventEnvelope,
  assertJsonSafeEvent,
  assertKnownGameEventShape,
  assertPublicGameEvent,
} from '../guards'

describe('event guards', () => {
  const baseEvent = {
    schemaVersion: 1,
    id: '1',
    seq: 1,
    round: 1,
    phase: 'work',
    visibility: 'public',
  } as const

  it('accepts tree yield and older fruit gains without a yield source, but rejects unknown sources', () => {
    const event = {
      ...baseEvent, type: 'resource.moved', resources: { fruit: 1 }, reason: 'cardEffect',
      from: { kind: 'card', cardId: 'W078_ForcingJar' }, to: { kind: 'player', playerId: 'p1' },
    }
    expect(() => assertKnownGameEventShape(event)).not.toThrow()
    expect(() => assertKnownGameEventShape({ ...event, yieldSource: 'fruitTree' })).not.toThrow()
    expect(() => assertKnownGameEventShape({ ...event, yieldSource: 'unknown' })).toThrow(/yieldSource/)
  })

  it('only accepts a recall origin for one worker returning home', () => {
    const worker = { playerId: 'p1', workerId: '1' }
    const event = { ...baseEvent, type: 'worker.returned', workers: [worker], to: 'home', trigger: { recallFromSpaceId: 'forest' } }
    expect(() => assertKnownGameEventShape(event)).not.toThrow()
    for (const invalid of [
      { ...event, trigger: { recallFromSpaceId: '' } }, { ...event, to: 'supply' },
      { ...event, workers: [] }, { ...event, workers: [worker, { playerId: 'p2', workerId: '2' }] },
    ]) {
      expect(() => assertKnownGameEventShape(invalid)).toThrow(/recallFromSpaceId/)
    }
  })

  it('accepts a completed card relocation only with public person and destination identities', () => {
    const event = { ...baseEvent, type: 'action.detailLogged', actionId: 'recall-placed-worker', playerId: 'p1', detailParts: {} }
    const move = { workerId: '1', fromSpaceId: 'forest', cardId: 'C022_BasketChair' }
    expect(() => assertKnownGameEventShape({ ...event, trigger: { workerMoveToCard: move } })).not.toThrow()
    for (const invalid of [{ ...move, workerId: '' }, { ...move, fromSpaceId: null }, { ...move, cardId: 1 }, { ...move, extra: true }]) {
      expect(() => assertKnownGameEventShape({ ...event, trigger: { workerMoveToCard: invalid } })).toThrow(/workerMoveToCard/)
    }
  })

  it('accepts a reserved fence payment identity and rejects malformed identities', () => {
    const fence = { ...baseEvent, type: 'farm.fenceBuilt', fences: [], newlyUsedTiles: [], newlyEnclosedPastureTiles: [] }
    expect(() => assertKnownGameEventShape({ ...fence, paymentId: 'fence-payment' })).not.toThrow()
    for (const paymentId of ['', 1, null, {}]) {
      expect(() => assertKnownGameEventShape({ ...fence, paymentId })).toThrow(/paymentId/)
    }
  })

  it('accepts an actual summer heating waiver on the owning settlement', () => {
    expect(() => assertKnownGameEventShape({ ...baseEvent, type: 'harvest.heated', playerId: 'p1', required: 0, fuelUsed: 0,
      woodToFuel: 0, sickWorkerIds: [], seasonalWaiver: { season: 'summer', normalRequired: 2, waived: 2 } })).not.toThrow()
  })

  it.each([
    { season: 'monsoon', normalRequired: 2, waived: 2 },
    { season: 'summer', normalRequired: Number.NaN, waived: 2 },
    { season: 'summer', normalRequired: 2, waived: 1 },
    { season: 'summer', normalRequired: 0, waived: 0 },
    { season: 'summer', normalRequired: 2, waived: 2, cardId: 'not-a-card' },
  ])('rejects malformed or ineffective heating waivers %j', seasonalWaiver => {
    expect(() => assertKnownGameEventShape({ ...baseEvent, type: 'harvest.heated', playerId: 'p1', required: 0, fuelUsed: 0,
      woodToFuel: 0, sickWorkerIds: [], seasonalWaiver })).toThrow()
  })

  it.each([
    [[{ from: { kind: 'card', playerId: 'p1', cardId: 'Test_Card' }, resources: { fuel: 1 } }], true],
    [[{ from: { kind: 'card', playerId: 'p1' }, resources: { fuel: 1 } }], false],
    [{ fuel: 1 }, false],
  ])('checks the payment sources of a heating settlement: %j', (paymentSources, valid) => {
    const check = expect(() => assertKnownGameEventShape({ ...baseEvent, type: 'harvest.heated', playerId: 'p1', required: 1, fuelUsed: 1,
      paymentSources, woodToFuel: 0, sickWorkerIds: [] }))
    if (valid) check.not.toThrow()
    else check.toThrow()
  })

  it('accepts seasonal accumulation facts with signed actual adjustments', () => {
    expect(() => assertKnownGameEventShape({ ...baseEvent, type: 'action.accumulated', spaceId: 'reed-bank', resources: {}, normalResources: { reed: 1 }, seasonalAdjustments: [{ season: 'winter', resources: { reed: -1 } }] })).not.toThrow()
  })

  it.each([
    { seasonalAdjustments: [{ season: 'monsoon', resources: { reed: -1 } }] },
    { seasonalAdjustments: [{ season: 'winter', resources: { reed: Number.NaN } }] },
    { seasonalAdjustments: [{ season: 'winter', resources: { reed: -1 }, cardId: 'not-a-card' }] },
    { seasonalAdjustments: { season: 'winter', resources: { reed: -1 } } },
  ])('rejects malformed seasonal accumulation provenance %j', ({ seasonalAdjustments }) => {
    expect(() => assertKnownGameEventShape({ ...baseEvent, type: 'action.accumulated', spaceId: 'reed-bank', resources: {}, seasonalAdjustments })).toThrow()
  })

  it('accepts public json-safe events under size limit', () => {
    const event = {
      ...baseEvent,
      cardId: 'B021_HayloftBarn',
      key: 'foodCount',
      type: 'card.stateChanged',
      targetPlayerId: 'p1',
    }
    expect(() => assertGameEventEnvelope(event)).not.toThrow()
    expect(() => assertKnownGameEventShape(event)).not.toThrow()
    expect(() => assertPublicGameEvent(event)).not.toThrow()
    expect(() => assertJsonSafeEvent(event)).not.toThrow()
    expect(() => assertEventSizeUnderLimit(event, 4096)).not.toThrow()
  })

  it('accepts signed seasonal costs in payment facts, card receipts and action details', () => {
    const seasonalAdjustments = [{ season: 'spring', resources: { wood: -2 } }]
    for (const payload of [
      { type: 'resource.paid', resources: {}, paymentFor: 'fencing', seasonalAdjustments },
      { type: 'card.played', cardId: 'Major_Fireplace1', cardType: 'major', payment: { resources: {}, seasonalAdjustments } },
      { type: 'action.detailLogged', playerId: 'p1', actionId: 'fencing', detailParts: { costs: {}, seasonalAdjustments } },
    ]) expect(() => assertKnownGameEventShape({ ...baseEvent, ...payload })).not.toThrow()
  })

  it.each([
    { season: 'unknown', resources: { wood: -2 } },
    { season: 'spring', resources: { wood: Number.NaN } },
    { season: 'spring', resources: { unknown: 1 } },
    { season: 'spring', resources: { wood: -2 }, sourceCard: 'fake-season-card' },
  ])('rejects malformed seasonal payment metadata %j', adjustment => {
    expect(() => assertKnownGameEventShape({ ...baseEvent, type: 'resource.paid',
      resources: {}, paymentFor: 'fencing', seasonalAdjustments: [adjustment] })).toThrow(/seasonalAdjustments/)
  })

  it('accepts a field settlement receipt and rejects hidden or malformed payment metadata', () => {
    const field = { ...baseEvent, type: 'farm.fieldPlowed', fields: [], newlyUsedTiles: [] }
    const payment = { resources: { food: 1 }, seasonalAdjustments: [{ season: 'winter', resources: { food: 1 } }] }
    expect(() => assertKnownGameEventShape({ ...field, payment })).not.toThrow()
    expect(() => assertKnownGameEventShape({ ...field, payment: { ...payment, internalChoice: 'private' } })).toThrow()
    expect(() => assertKnownGameEventShape({ ...field, payment: { ...payment, resources: { food: Number.NaN } } })).toThrow()
  })

  it.each(['', null, 1, {}])('rejects invalid occurrence identity %j', occurrenceId => {
    expect(() => assertGameEventEnvelope({ ...baseEvent, type: 'game.started', occurrenceId }))
      .toThrow(/occurrenceId/)
  })

  it('accepts empty card infobox text as an explicit clear event', () => {
    expect(() => assertKnownGameEventShape({
      ...baseEvent,
      type: 'card.infoboxChanged',
      cardId: 'C115_Sower',
      text: '',
      targetPlayerId: 'p1',
    })).not.toThrow()
  })

  it.each([[true, [{ playerId: 'p2' }, { text: ': —' }]], [false, 'p2'], [false, [{ name: 'x' }]], [false, [{ text: 1 }]]])(
    'accepts infobox parts only as text and player ids: %s %j', (valid, infoboxParts) => {
      const check = () => assertKnownGameEventShape({
        ...baseEvent, type: 'card.infoboxChanged', cardId: 'C115_Sower', text: '', targetPlayerId: 'p1', trigger: { infoboxParts },
      })
      if (valid) expect(check).not.toThrow()
      else expect(check).toThrow(/infoboxParts/)
    })

  it('accepts action exclusive-use clear events', () => {
    expect(() => assertKnownGameEventShape({
      ...baseEvent,
      round: 13,
      type: 'action.exclusiveUseCleared',
      actionId: 'round-14-action',
      playerId: 'p1',
      sourceCardId: 'B023_FinalScenario',
    })).not.toThrow()
  })

  it('accepts public action detail log events', () => {
    expect(() => assertKnownGameEventShape({
      ...baseEvent,
      type: 'action.detailLogged',
      playerId: 'p1',
      actionId: 'forest',
      detailParts: {
        gains: { wood: 3 },
        costs: {},
        effects: {},
      },
    })).not.toThrow()
  })

  it('accepts known continuation restore reasons', () => {
    expect(() => assertKnownGameEventShape({
      ...baseEvent,
      type: 'continuation.restored',
      reason: 'scopeRollback',
    })).not.toThrow()
    expect(() => assertKnownGameEventShape({
      ...baseEvent,
      type: 'continuation.restored',
      reason: 'unknown',
    })).toThrow(/known continuation restore reason/)
  })

  it('rejects private payloads in action detail log events', () => {
    expect(() => assertKnownGameEventShape({
      ...baseEvent,
      type: 'action.detailLogged',
      playerId: 'p1',
      actionId: 'forest',
      detailParts: {
        gains: { wood: 3 },
        minorHand: ['E078_SleightofHand'],
      },
    })).toThrow(/private payload/)
  })

  it('accepts future meeple queued source summaries', () => {
    expect(() => assertKnownGameEventShape({
      ...baseEvent,
      type: 'futureMeeple.queued',
      playerId: 'p1',
      cardId: 'B157_Salter',
      entries: [{ round: 4, resources: { food: 2 } }],
      sourceSummary: {
        key: 'log.salterFutureFood',
        params: {
          cardId: 'B157_Salter',
          animals: '2 sheep',
          sheep: 2,
          boar: 0,
          cattle: 0,
          futureFood: 6,
          schedule: '2 food in rounds 4-6',
        },
      },
    })).not.toThrow()
  })

  it('accepts stable tokens in future meeple queued entries', () => {
    expect(() => assertKnownGameEventShape({
      ...baseEvent,
      type: 'futureMeeple.queued',
      playerId: 'p1',
      cardId: 'A089_StablePlanner',
      entries: [{ round: 6, resources: { stable: 1 } }],
    })).not.toThrow()
  })

  it('accepts parent mother scheduled events', () => {
    expect(() => assertKnownGameEventShape({
      ...baseEvent,
      type: 'parent.motherScheduled',
      playerId: 'p1',
      cardId: 'PR02',
      targetRound: 12,
      reward: 'field',
    })).not.toThrow()
  })

  it('accepts fence-built provenance metadata', () => {
    expect(() => assertKnownGameEventShape({
      ...baseEvent,
      type: 'farm.fenceBuilt',
      newlyUsedTiles: [],
      newlyEnclosedPastureTiles: [],
      fences: [{ edge: 'H-0-0', type: 'fence' }],
      newFenceEdges: ['H-0-0'],
      newPastures: [{ tiles: [{ row: 0, col: 0 }] }],
    })).not.toThrow()
  })

  it.each([
    { type: 'farm.spacesUsed' },
    { type: 'farm.terrainChanged', playerId: 'p1', operation: 'remove', changes: [] },
    { type: 'farm.fieldPlowed', fields: [] },
    { type: 'farm.roomBuilt', rooms: [] },
    { type: 'farm.stableBuilt', stables: [] },
    { type: 'farm.fenceBuilt', fences: [], newlyEnclosedPastureTiles: [] },
  ])('requires owned geometry facts for $type', payload => {
    const event = { ...baseEvent, ...payload }
    expect(() => assertKnownGameEventShape(event)).toThrow(/newlyUsedTiles/)
    expect(() => assertKnownGameEventShape({ ...event, newlyUsedTiles: [] })).not.toThrow()
    expect(() => assertKnownGameEventShape({ ...event, newlyUsedTiles: [{ playerId: 'p1', row: 0, col: 1 }] })).not.toThrow()
    for (const malformed of [[{ row: 0, col: 1 }], [{ playerId: 'p1', row: '0', col: 1 }], [{ playerId: 'p1', row: 0, col: 1, extra: true }]]) {
      expect(() => assertKnownGameEventShape({ ...event, newlyUsedTiles: malformed })).toThrow(/newlyUsedTiles/)
    }
  })

  it('requires owned newly enclosed pasture tiles separately from newly used tiles', () => {
    const event = { ...baseEvent, type: 'farm.fenceBuilt', fences: [], newlyUsedTiles: [] }
    expect(() => assertKnownGameEventShape(event)).toThrow(/newlyEnclosedPastureTiles/)
    for (const newlyEnclosedPastureTiles of [[], [{ playerId: 'p1', row: 0, col: 0 }]]) {
      expect(() => assertKnownGameEventShape({ ...event, newlyEnclosedPastureTiles })).not.toThrow()
    }
    for (const malformed of [null, [{ row: 0, col: 0 }], [{ playerId: 'p1', row: 0, col: '0' }],
      [{ playerId: 'p1', row: 0, col: 0, extra: true }]]) {
      expect(() => assertKnownGameEventShape({ ...event, newlyEnclosedPastureTiles: malformed }))
        .toThrow(/newlyEnclosedPastureTiles/)
    }
  })

  it('accepts supply tokens in resource paid events', () => {
    expect(() => assertKnownGameEventShape({
      ...baseEvent,
      type: 'resource.paid',
      resources: { fence: 1, stable: 1 },
      paymentFor: 'cardEffect',
      paymentSources: [
        {
          from: { kind: 'player', playerId: 'p1' },
          resources: { fence: 1, stable: 1 },
        },
      ],
    })).not.toThrow()
  })

  it('rejects supply tokens outside resource paid events', () => {
    expect(() => assertKnownGameEventShape({
      ...baseEvent,
      type: 'resource.moved',
      resources: { fence: 1 },
      from: { kind: 'supply' },
      to: { kind: 'player', playerId: 'p1' },
      reason: 'gain',
    })).toThrow(/unknown resource fence/)

    expect(() => assertKnownGameEventShape({
      ...baseEvent,
      type: 'resource.moved',
      resources: { stable: 1 },
      from: { kind: 'supply' },
      to: { kind: 'player', playerId: 'p1' },
      reason: 'gain',
    })).toThrow(/unknown resource stable/)

    expect(() => assertKnownGameEventShape({
      ...baseEvent,
      type: 'action.accumulated',
      spaceId: 'forest',
      resources: { fence: 1 },
    })).toThrow(/unknown resource fence/)

    expect(() => assertKnownGameEventShape({
      ...baseEvent,
      type: 'action.accumulated',
      spaceId: 'forest',
      resources: { stable: 1 },
    })).toThrow(/unknown resource stable/)
  })

  it.each([
    [
      'resource.moved resources',
      {
        resources: undefined,
        type: 'resource.moved',
        from: { kind: 'supply' },
        to: { kind: 'player', playerId: 'p1' },
        reason: 'gain',
      },
      /resources/,
    ],
    [
      'resource.moved reason',
      {
        resources: { wood: 1 },
        type: 'resource.moved',
        from: { kind: 'supply' },
        to: { kind: 'player', playerId: 'p1' },
      },
      /reason/,
    ],
    [
      'resource.paid paymentFor',
      {
        resources: { food: 1 },
        type: 'resource.paid',
      },
      /paymentFor/,
    ],
    [
      'farm.sown crop',
      {
        type: 'farm.sown',
        sows: [{ location: { kind: 'field', playerId: 'p1', row: 0, col: 0 }, added: 2 }],
      },
      /sows\[0\]\.crop/,
    ],
    [
      'farm.cropRemoved reason',
      {
        type: 'farm.cropRemoved',
        crops: [{ location: { kind: 'field', playerId: 'p1', row: 0, col: 0 }, crop: 'grain', amount: 1 }],
      },
      /reason/,
    ],
    [
      'farm.cropAdded crop',
      {
        type: 'farm.cropAdded',
        reason: 'cardEffect',
        crops: [{ location: { kind: 'field', playerId: 'p1', row: 0, col: 0 }, amount: 1 }],
      },
      /crops\[0\]\.crop/,
    ],
    [
      'farm.animalDiscarded reason',
      {
        type: 'farm.animalDiscarded',
        animals: { sheep: 1 },
      },
      /reason/,
    ],
    [
      'worker.returned to',
      {
        type: 'worker.returned',
        workers: [{ playerId: 'p1', workerId: '1' }],
      },
      /to/,
    ],
    [
      'worker.placed workerId',
      {
        type: 'worker.placed',
        spaceId: 'forest',
      },
      /workerId/,
    ],
    [
      'card.played cardId',
      {
        type: 'card.played',
        cardType: 'minor',
      },
      /cardId/,
    ],
    [
      'farm.renovated rooms',
      {
        type: 'farm.renovated',
        playerId: 'p1',
        from: 'wood',
        to: 'clay',
      },
      /rooms/,
    ],
    [
      'futureMeeple.queued entries round',
      {
        type: 'futureMeeple.queued',
        playerId: 'p1',
        cardId: 'E047_SyrupTap',
        entries: [{ resources: { wood: 1 } }],
      },
      /entries\[0\]\.round/,
    ],
    [
      'round.started round',
      {
        round: undefined,
        type: 'round.started',
      },
      /round/,
    ],
  ])('rejects missing required event field for %s', (_name, event, error) => {
    expect(() => assertKnownGameEventShape({ ...baseEvent, ...event })).toThrow(error)
  })

  it('rejects private visibility and non-json values', () => {
    expect(() => assertPublicGameEvent({ visibility: 'private' })).toThrow(/public/)
    expect(() => assertJsonSafeEvent({ value: () => 1 })).toThrow(/JSON-safe/)
    expect(() => assertJsonSafeEvent({ value: Symbol('private') })).toThrow(/JSON-safe/)
  })

  it('rejects undefined and non-finite numbers', () => {
    expect(() => assertJsonSafeEvent({ value: undefined })).toThrow(/JSON-safe/)
    expect(() => assertJsonSafeEvent({ value: Number.NaN })).toThrow(/JSON-safe/)
    expect(() => assertJsonSafeEvent({ value: Infinity })).toThrow(/JSON-safe/)
  })

  it('rejects malformed event envelopes', () => {
    expect(() => assertGameEventEnvelope({
      schemaVersion: 2,
      id: '1',
      seq: 1,
      round: 1,
      phase: 'work',
      type: 'resource.moved',
    })).toThrow(/schemaVersion/)
    expect(() => assertGameEventEnvelope({
      schemaVersion: 1,
      id: '1',
      seq: -1,
      round: 1,
      phase: 'work',
      type: 'resource.moved',
    })).toThrow(/seq/)
  })

  it('rejects unknown event types and schema fields', () => {
    expect(() => assertKnownGameEventShape({
      schemaVersion: 1,
      id: '1',
      seq: 1,
      round: 1,
      phase: 'work',
      type: 'unknown.event',
      visibility: 'public',
    })).toThrow(/Unknown GameEvent type/)
    expect(() => assertKnownGameEventShape({
      schemaVersion: 1,
      id: '1',
      seq: 1,
      round: 1,
      phase: 'work',
      type: 'resource.moved',
      visibility: 'public',
      resources: { wood: 1 },
      from: { kind: 'supply' },
      to: { kind: 'player', playerId: 'p1' },
      reason: 'gain',
      privateHand: ['E001_PrivateCard'],
    })).toThrow(/Unknown GameEvent field privateHand/)
  })

  it('rejects nested private shapes in public event schema fields', () => {
    expect(() => assertKnownGameEventShape({
      schemaVersion: 1,
      id: '1',
      seq: 1,
      round: 1,
      phase: 'work',
      type: 'resource.moved',
      visibility: 'public',
      resources: { wood: 1 },
      from: { kind: 'supply' },
      to: { kind: 'player', playerId: 'p1', minorHand: ['E001_PrivateCard'] },
      reason: 'gain',
    })).toThrow(/to/)

    expect(() => assertKnownGameEventShape({
      schemaVersion: 1,
      id: '1',
      seq: 1,
      round: 1,
      phase: 'work',
      type: 'resource.moved',
      visibility: 'public',
      resources: { wood: 1, prompt: { kind: 'choose-card' } },
      from: { kind: 'supply' },
      to: { kind: 'player', playerId: 'p1' },
      reason: 'gain',
    })).toThrow(/resources/)

    expect(() => assertKnownGameEventShape({
      schemaVersion: 1,
      id: '1',
      seq: 1,
      round: 1,
      phase: 'work',
      type: 'resource.paid',
      visibility: 'public',
      resources: { food: 1 },
      paymentFor: 'feeding',
      paymentSources: [
        {
          from: { kind: 'player', playerId: 'p1', draft: { pools: {} } },
          resources: { food: 1 },
        },
      ],
    })).toThrow(/paymentSources/)

    expect(() => assertKnownGameEventShape({
      schemaVersion: 1,
      id: '1',
      seq: 1,
      round: 1,
      phase: 'work',
      type: 'resource.moved',
      visibility: 'public',
      resources: { wood: 1 },
      from: { kind: 'supply' },
      to: { kind: 'player', playerId: 'p1' },
      reason: 'gain',
      trigger: { phase: 'after', prompt: 'private' },
    })).toThrow(/private payload/)

    expect(() => assertKnownGameEventShape({
      schemaVersion: 1,
      id: '1',
      seq: 1,
      round: 1,
      phase: 'work',
      type: 'resource.paid',
      visibility: 'public',
      resources: { food: 1 },
      paymentFor: 'feeding',
      bonusChoiceIndex: { prompt: 1 },
    })).toThrow(/private payload/)
  })

  it('rejects a value on card state change events', () => {
    const base = {
      schemaVersion: 1,
      id: '1',
      seq: 1,
      round: 1,
      phase: 'work',
      type: 'card.stateChanged',
      visibility: 'public',
      cardId: 'B021_HayloftBarn',
      key: 'foodCount',
      targetPlayerId: 'p1',
    }

    expect(() => assertKnownGameEventShape(base)).not.toThrow()
    expect(() => assertKnownGameEventShape({ ...base, value: 3 })).toThrow(/value/)
  })

  it('rejects events over the size limit', () => {
    expect(() => assertEventSizeUnderLimit({ payload: 'x'.repeat(4097) }, 4096)).toThrow(/4096/)
  })
})
