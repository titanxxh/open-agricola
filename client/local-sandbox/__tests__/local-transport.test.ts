import { describe, expect, it, vi } from 'vitest'
import { createPaperKnifeSelection, paperKnifeCandidates } from '../../../server/__tests__/_helpers/outcome-rehearsal-fixture'
import { serializeSessionSnapshot } from '../../../shared/session/serialization'
import type { RehearsalOffer } from '../../services/gameTransport'
import { LocalGameTransport } from '../local-transport.ts'
import type { GameSyncPayload } from '../../../shared/contract/protocol/game.ts'
import { FakeWorker } from './fake-worker.ts'
import { getActiveCardRegistry, setActiveCardRegistry } from '../../../shared/cards/active-registry'
import { CardRegistry } from '../../../shared/cards/registry'
import type { PersistedLocalGame } from '../protocol'

const CONFIG = { cards: [], playerCount: 2, seed: 42 }

describe('LocalGameTransport', () => {
  it('keeps farm restrictions session-bound through the sandbox worker protocol', async () => {
    const persisted: PersistedLocalGame[][] = [[], []]
    const transports = persisted.map(snapshots => new LocalGameTransport({
      cards: [], playerCount: 2, seed: 42, deckIds: ['A'],
    }, { workerFactory: () => new FakeWorker(), onPersist: snapshot => snapshots.push(snapshot) }))
    const [locked, ordinary] = transports
    if (!locked || !ordinary) throw new Error('Expected two local transports')
    const previous = getActiveCardRegistry()
    try {
      for (const transport of transports) {
        const initial = await transport.start()
        const state = initial.state
        for (const player of state.players) {
          player.minorHand = ['__test_placeholder__']
          player.occupationHand = ['__test_placeholder__']
        }
        if (transport === locked) {
          state.players[0]!.minorPlayed = ['B038_FutureBuildingSite']
          state.players[0]!.cardStates.B038_FutureBuildingSite = {
            extraData: { locked: [{ row: 0, col: 0 }] },
          }
        }
        const loaded = await transport.loadGame(state)
        expect(loaded.ok).toBe(true)
        expect(loaded.state.players).toHaveLength(2)
        expect(loaded.interaction.stateId).toBe('idle')
      }
      const before = persisted.map(snapshots => JSON.stringify(snapshots.at(-1)))
      for (const ambient of [null, new CardRegistry()]) {
        setActiveCardRegistry(ambient)
        expect(await locked.validateFarmChoice('plow', 'p1', { tile: { row: 0, col: 0 } }))
          .toEqual({ valid: false, error: 'LOCKED' })
        expect(await ordinary.validateFarmChoice('plow', 'p1', { tile: { row: 0, col: 0 } }))
          .toEqual({ valid: true, error: null })
        expect(await locked.validateFarmChoice('plow', 'p1', { tile: { row: 0, col: 1 } }))
          .toEqual({ valid: true, error: null })
        expect(getActiveCardRegistry()).toBe(ambient)
      }
      await locked.getState()
      await ordinary.getState()
      expect(persisted.map(snapshots => JSON.stringify(snapshots.at(-1)))).toEqual(before)
    } finally {
      transports.forEach(transport => transport.destroy())
      setActiveCardRegistry(previous)
    }
  })

  it('keeps local rehearsal previews in the worker and persists only the real draw', async () => {
    const candidates = [...paperKnifeCandidates.slice(0, 2), 'C121_ClayKneader']
    const selection = createPaperKnifeSelection(4233, candidates)
    const persisted = {
      schemaVersion: 1, config: CONFIG, serializedState: serializeSessionSnapshot(selection.state, selection),
    }
    selection.dispose()
    const saves = vi.fn()
    const snapshots = vi.fn()
    const offers: RehearsalOffer[] = []
    const transport = new LocalGameTransport(CONFIG, {
      viewer: { mode: 'viewer', visiblePlayerIds: ['p1'] }, workerFactory: () => new FakeWorker(), onPersist: saves,
    })
    transport.onSnapshot(snapshots)
    transport.onOutcomeRehearsalOffer(offer => { if (offer) offers.push(offer) })
    try {
      await transport.startFromPersisted(persisted)
      expect(await transport.commitSelection(0, { cardIds: candidates })).toMatchObject({
        ok: false, error: 'protectedObservationRejected',
      })
      expect(offers).toEqual([{
        playerIndex: 0, offerId: expect.any(String), requiredActionNameKey: 'actions.renovate-house.name',
      }])
      const offer = offers[0]!
      saves.mockClear()
      snapshots.mockClear()
      let result = await transport.startOutcomeRehearsal(0, offer.offerId)
      expect(result).toMatchObject({ status: 'active', position: 1 })
      if (result.status !== 'active') throw new Error('Expected active rehearsal')
      expect(await transport.applyOutcomeRehearsalCommand(1, result.id, { type: 'abandon' })).toEqual({ status: 'rejected' })
      const abandoned = await transport.applyOutcomeRehearsalCommand(0, result.id, { type: 'abandon' })
      expect(abandoned).toMatchObject({ status: 'abandoned', offerId: expect.any(String) })
      if (abandoned.status !== 'abandoned' || !abandoned.offerId) throw new Error('Expected replacement offer')
      expect(await transport.startOutcomeRehearsal(0, offer.offerId)).toEqual({ status: 'rejected' })
      result = await transport.startOutcomeRehearsal(0, abandoned.offerId)
      for (const candidate of candidates) {
        expect(result).toMatchObject({ status: 'active', candidate })
        if (result.status !== 'active') throw new Error('Expected active rehearsal')
        const interaction = result.response.interaction
        if (interaction.stateId !== 'wait' || interaction.request.kind !== 'choice') throw new Error('Expected play choice')
        const play = interaction.request.options.find(option => option.sourceCard === 'A003_PaperKnife' && option.value !== '__skip__')
        if (!play) throw new Error('Expected A003_PaperKnife choice')
        expect(saves).not.toHaveBeenCalled()
        expect(snapshots).not.toHaveBeenCalled()
        result = await transport.applyOutcomeRehearsalCommand(0, result.id, { type: 'choice', value: play.value })
        if (result.status !== 'passed') throw new Error('Expected a passed candidate awaiting confirmation')
        expect(result.response.state.log).toContainEqual(expect.objectContaining({
          key: 'log.playOccupation', params: expect.objectContaining({ occupations: candidate }),
        }))
        expect(saves).not.toHaveBeenCalled()
        expect(snapshots).not.toHaveBeenCalled()
        result = await transport.applyOutcomeRehearsalCommand(0, result.id, { type: 'nextCandidate' })
      }
      expect(result).toEqual({ status: 'completed' })
      expect(saves).toHaveBeenCalledTimes(1)
      expect(snapshots).toHaveBeenCalledTimes(1)
      expect(snapshots.mock.calls[0]![0].state.players[0].houseType).toBe('clay')
    } finally { transport.destroy() }
  })

  it('quotes a fence draft through the worker without publishing or persisting a new snapshot', async () => {
    const transport = new LocalGameTransport(CONFIG, { workerFactory: () => new FakeWorker(), viewer: { visiblePlayerIds: ['p1'], mode: 'viewer' } })
    const snapshots: GameSyncPayload[] = []
    transport.onSnapshot(payload => snapshots.push(payload))
    try {
      const initial = await transport.start()
      initial.state.round = 14
      for (const player of initial.state.players) {
        player.minorHand = ['__test_placeholder__']
        player.occupationHand = ['__test_placeholder__']
      }
      initial.state.players[0]!.resources.wood = 10
      initial.state.actionSpaces.find(space => space.id === 'fencing')!.roundAvailable = 1
      await transport.loadGame(initial.state)
      const pending = await transport.takeAction(0, 'fencing')
      expect(pending.ok, pending.error).toBe(true)
      if (pending.interaction.stateId !== 'wait' || !pending.interaction.requestKey) throw new Error('Expected fence request')
      const requestKey = pending.interaction.requestKey
      const count = snapshots.length
      const edges = ['H-0-0', 'H-1-0', 'V-0-0', 'V-0-1']
      expect(await transport.quoteFenceSelection(0, requestKey, { edges })).toEqual({
        requestKey, woodCost: 4, affordable: true, valid: true, error: null,
      })
      expect(snapshots).toHaveLength(count)
      const stray = { edges, extraWood: 0 } as never
      await expect(transport.quoteFenceSelection(0, requestKey, stray)).rejects.toThrow('Invalid fence selection')
      await expect(transport.commitSelection(0, stray)).rejects.toThrow('invalid payload')
      expect(snapshots).toHaveLength(count)
      expect((await transport.commitSelection(0, { edges })).state.players[0]!.resources.wood).toBe(6)
    } finally { transport.destroy() }
  })

  it('starts a game and dispatches calls through the worker', async () => {
    const transport = new LocalGameTransport(CONFIG, { workerFactory: () => new FakeWorker() })
    const snapshots: GameSyncPayload[] = []
    transport.onSnapshot((payload) => snapshots.push(payload))

    const initial = await transport.start()
    expect(initial.ok).toBe(true)
    expect(initial.state.players).toHaveLength(2)

    const updated = await transport.devSetResources(0, { food: 6 })
    expect(updated.state.players[0]?.resources.food).toBe(6)
    expect(snapshots).toHaveLength(2)
    transport.destroy()
  })

  it('exposes farm-choice validation through the raw channel', async () => {
    const transport = new LocalGameTransport(CONFIG, { workerFactory: () => new FakeWorker() })
    const initial = await transport.start()
    const playerId = initial.state.players[0]!.id

    const missing = await transport.validateFarmChoice('room', 'nobody', {})
    expect(missing).toEqual({ valid: false, error: 'Player not found', requestError: true })

    const noSelection = await transport.validateFarmChoice('sow', playerId, {})
    expect(noSelection).toEqual({ valid: false, error: 'NO_SELECTION' })
    transport.destroy()
  })

  it('terminates a stuck worker and recovers from the last persist snapshot', async () => {
    const workers: FakeWorker[] = []
    let swallowNext = false
    const recoveries: string[] = []
    const transport = new LocalGameTransport(CONFIG, {
      timeoutMs: 20,
      workerFactory: () => {
        const worker = new FakeWorker((request) =>
          swallowNext && request.kind === 'call' && request.method === 'takeAction')
        workers.push(worker)
        return worker
      },
      onRecovered: (info) => recoveries.push(info.error),
    })
    const snapshots: GameSyncPayload[] = []
    transport.onSnapshot((payload) => snapshots.push(payload))

    await transport.start()
    await transport.devSetResources(0, { food: 8 })

    swallowNext = true
    await expect(transport.takeAction(0, 'meeting-place')).rejects.toMatchObject({ message: expect.stringMatching(/timed out/) })
    swallowNext = false

    await new Promise((resolve) => setTimeout(resolve, 50))

    expect(workers[0]?.terminated).toBe(true)
    expect(workers).toHaveLength(2)
    expect(recoveries).toEqual(['local sandbox timed out'])
    const recovered = snapshots[snapshots.length - 1]
    expect(recovered?.state.players[0]?.resources.food).toBe(8)

    const after = await transport.devSetResources(1, { wood: 5 })
    expect(after.state.players[1]?.resources.wood).toBe(5)
    expect(after.state.players[0]?.resources.food).toBe(8)
    transport.destroy()
  })

  it('stays dead-but-consistent when init itself times out', async () => {
    const transport = new LocalGameTransport(CONFIG, {
      timeoutMs: 20,
      workerFactory: () => new FakeWorker(() => true),
    })
    await expect(transport.start()).rejects.toMatchObject({ message: expect.stringMatching(/timed out/) })
    transport.destroy()
  })

  it('rejects start() when the worker errors before ready', async () => {
    const transport = new LocalGameTransport(CONFIG, {
      timeoutMs: 5_000,
      workerFactory: () => new FakeWorker(() => false, { failOnStart: true }),
    })
    await expect(transport.start()).rejects.toMatchObject({ message: expect.stringMatching(/worker failed to load/) })
    transport.destroy()
  })

  it('starts the startup deadline only after the worker code is downloaded', async () => {
    let finishDownload!: () => void
    const loaded = new Promise<void>(resolve => { finishDownload = resolve })
    const transport = new LocalGameTransport(CONFIG, {
      timeoutMs: 20,
      workerFactory: () => new FakeWorker(() => false, { loaded }),
    })
    const started = transport.start()
    // The download outlasts the 20 ms startup deadline without failing start().
    await new Promise(resolve => setTimeout(resolve, 60))
    finishDownload()
    const initial = await started
    expect(initial.state.players).toHaveLength(2)
    transport.destroy()
  })

  it('reports a failed download instead of the startup deadline', async () => {
    const transport = new LocalGameTransport(CONFIG, {
      timeoutMs: 20,
      workerFactory: () => new FakeWorker(() => false, { failOnStart: true, loaded: new Promise<void>(() => undefined) }),
    })
    await expect(transport.start()).rejects.toMatchObject({ message: 'worker failed to load' })
    transport.destroy()
  })

  it('serializes mutating commands — a concurrent second command is rejected', async () => {
    let swallow = false
    const transport = new LocalGameTransport(CONFIG, {
      workerFactory: () => new FakeWorker(
        (req) => swallow && req.kind === 'call' && req.method === 'takeAction',
      ),
    })
    await transport.start()

    swallow = true
    const first = transport.takeAction(0, 'meeting-place') // swallowed → stays in flight
    const firstSettled = first.catch(() => 'rejected')
    await expect(transport.takeAction(0, 'grove')).rejects.toMatchObject({ message: expect.stringMatching(/in flight/) })

    // getState is a read and must not be blocked by the in-flight guard.
    await expect(transport.getState()).resolves.toBeTruthy()

    transport.destroy() // rejects the still-pending first command
    await expect(firstSettled).resolves.toBe('rejected')
  })

  it('terminates the previous worker when a failed restore falls back to start', async () => {
    const workers: FakeWorker[] = []
    const transport = new LocalGameTransport(CONFIG, {
      workerFactory: () => { const w = new FakeWorker(); workers.push(w); return w },
    })

    // A schema mismatch makes restore reject after the worker was already spawned.
    await expect(transport.startFromPersisted({
      schemaVersion: 999,
      config: CONFIG,
      serializedState: {} as never,
    })).rejects.toMatchObject({ message: expect.stringMatching(/schema/) })

    await transport.start() // fallback
    expect(workers).toHaveLength(2)
    expect(workers[0]?.terminated, 'the failed-restore worker must be terminated').toBe(true)
    transport.destroy()
  })
})
