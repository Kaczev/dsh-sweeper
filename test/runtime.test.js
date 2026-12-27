import assert from 'node:assert/strict'
import { access, lstat, mkdir, mkdtemp, rename, rm, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { settingsRoute } from '../src/host.js'
import { initialState } from '../src/policy.js'
import { createRuntime } from '../src/runtime.js'
import { createSweeper } from '../src/sweeper.js'

const old = new Date('2020-01-01T00:00:00Z')
const cutoff = Date.parse('2021-01-01T00:00:00Z')

async function fixture(t, options = {}) {
  const base = await mkdtemp(join(tmpdir(), 'dsh-sweeper-fixture-'))
  t.after(() => rm(base, { recursive: true, force: true }))
  const root = join(base, 'logs')
  const domain = join(base, 'workspace')
  await mkdir(domain)
  const globalPath = join(domain, 'workspace.json')
  const headers = new Map()
  const live = new Map()
  const goals = new Map()
  const locks = new Set()
  const activity = new Set()
  const schedules = []
  const deletions = []
  const middleware = new Map()
  const reads = []
  let listCalls = 0
  let tail = Promise.resolve()
  let sequence = 0
  let state = { initialized: true, workspaceIds: [], archivedSessionIds: [], pinnedSessionIds: [] }

  async function setState(next) {
    const temp = join(domain, `temp-${sequence++}`)
    await writeFile(temp, JSON.stringify({ unit: { name: 'workspace', version: 3 }, global: next, tables: {} }))
    await rename(temp, globalPath)
    state = next
  }
  await setState(state)
  const unit = { path: globalPath, descriptor: { name: 'workspace', version: 3 } }
  const enqueueRegistryOperation = fn => {
    const task = tail.then(fn)
    tail = task.catch(() => {})
    return task
  }
  const registry = {
    get archivedSessionIds() { return state.archivedSessionIds },
    get pinnedSessionIds() { return state.pinnedSessionIds },
    requireState: () => state,
    setState,
    enqueueOperation: enqueueRegistryOperation,
    async deleteSession(id) {
      if (locks.has(id)) throw Object.assign(new Error('held'), { name: 'SessionAlreadyOwnedError' })
      assert.equal(locks.size, 0)
      deletions.push(id)
      headers.delete(id)
      await enqueueRegistryOperation(() => setState({ ...state, archivedSessionIds: state.archivedSessionIds.filter(value => value !== id) }))
      return [id]
    },
    archiveSession(id) {
      return enqueueRegistryOperation(async () => {
        if (state.archivedSessionIds.includes(id)) return
        const found = await middleware.get('workspace/session-activity')({ sessionId: id }, async () =>
          activity.has(id) ? [{ kind: 'test' }] : [])
        if (found.length) throw Object.assign(new Error('active'), { name: 'WorkspaceActiveSessionError' })
        await setState({ ...state, archivedSessionIds: [...state.archivedSessionIds, id] })
      })
    },
  }
  const persistence = {
    root,
    capabilities: () => ({ delete: options.backend === undefined }),
    name: options.backend ?? 'session-persistence-jsonl',
    locate: ({ id }) => ({ kind: 'jsonl', path: join(root, '_no-cwd', id, 'session.v4.jsonl') }),
    async stat(id) {
      const header = headers.get(id)
      if (!header) return undefined
      const location = { kind: 'jsonl', path: join(root, '_no-cwd', id, 'session.v4.jsonl') }
      const stats = await lstat(location.path).catch(error => {
        if (error.code !== 'ENOENT') throw error
      })
      if (!stats) return undefined
      const snapshot = { header, revision: `${stats.ino}:${stats.mtimeMs}:${stats.size}`, sizeBytes: stats.size }
      if (!options.omitEventCount) snapshot.eventCount = (goals.get(id) ?? []).length
      if (!options.publicRuntime) Object.assign(snapshot, { location, formatStatus: 'current' })
      return snapshot
    },
    async list() {
      listCalls += 1
      await options.listGate?.()
      return (await Promise.all([...headers.keys()].map(id => this.stat(id)))).filter(Boolean)
    },
    async open(id, mode) {
      if (mode === 'write') {
        if (locks.has(id)) throw Object.assign(new Error('held'), { name: 'SessionAlreadyOwnedError' })
        locks.add(id)
      }
      return {
        read: async (...args) => {
          reads.push({ id, args })
          await options.readGate?.(id)
          const [offset = 0, length] = args
          return { events: (goals.get(id) ?? []).slice(offset, length === undefined ? undefined : offset + length) }
        },
        close: async () => { if (mode === 'write') locks.delete(id) },
      }
    },
  }
  const services = {
    workspaceRegistry: registry,
    sessionPersistence: persistence,
    storageDomain: { get: name => name === 'workspace' ? { unit } : undefined },
    sessions: { list: () => [...live.values()], get: id => live.get(id) },
    schedule: { catalog: () => {
      if (options.scheduleFailure?.()) throw new Error('schedule catalog unavailable')
      return schedules
    } },
  }
  if (options.version === '0.3.0-rc.1' || options.noDelete) delete registry.deleteSession
  if (options.noCapabilities) delete persistence.capabilities
  const runtime = createRuntime({
    get: name => services[name],
    on: (name, handler) => middleware.set(name, handler),
    waterfall: (name, payload, fallback) => middleware.get(name)(payload, () =>
      activity.has(payload.sessionId) ? Promise.resolve([{ kind: 'test' }]) : fallback()),
    logger: { warn() {} },
  }, { protectedSession: id => id === 'primary' })

  async function add(id, extra = {}) {
    const header = { id, createdAt: +old, ...extra }
    const { path } = persistence.locate(header)
    await mkdir(dirname(path), { recursive: true })
    await writeFile(path, 'sample')
    await utimes(path, old, old)
    headers.set(id, header)
    return path
  }
  return { runtime, registry, persistence, add, live, goals, locks, activity, schedules, deletions, globalPath, reads, listCalls: () => listCalls }
}

const goal = phase => [{ type: 'goal/change', data: { kind: 'goal/change', version: 1, operation: 'set', goal: { phase } } }]

test('archive checks fresh activity and policy inside the native queue', async t => {
  const f = await fixture(t)
  const path = await f.add('ordinary')
  await f.add('busy')
  await f.add('goal')
  await f.add('recent-event')
  f.activity.add('busy')
  f.goals.set('goal', goal('paused'))
  f.goals.set('recent-event', [{ type: 'session/test', time: cutoff + 1 }])
  assert.equal(await f.runtime.archive('busy', cutoff), null)
  assert.equal(await f.runtime.archive('goal', cutoff), null)
  assert.equal(await f.runtime.archive('recent-event', cutoff), null)
  assert.equal(await f.runtime.archive('ordinary', cutoff, updatedAt => updatedAt > cutoff), null)
  const result = await f.runtime.archive('ordinary', cutoff, updatedAt => updatedAt === +old)
  assert.equal(result.bytes, 6)
  assert.deepEqual(f.registry.archivedSessionIds, ['ordinary'])
  assert.equal(await f.runtime.archive('ordinary', cutoff), null)
  await access(path)
})

test('native deletion verifies policy and leaves files, locks and accounting to the registry', async t => {
  const f = await fixture(t)
  const path = await f.add('ordinary')
  const previous = join(dirname(path), 'session.v3.jsonl')
  await writeFile(previous, 'older')
  await f.registry.archiveSession('ordinary')
  const [record] = await f.runtime.list()
  assert.equal(record.sizeBytes, 6)
  assert.equal(record.deletable, true)

  f.locks.add('ordinary')
  assert.equal(await f.runtime.remove('ordinary', id => id === 'ordinary'), null)
  await access(path)
  f.locks.delete('ordinary')
  assert.equal(await f.runtime.remove('ordinary', id => id !== 'ordinary'), null)
  f.activity.add('ordinary')
  assert.equal(await f.runtime.remove('ordinary', () => true), null)
  f.activity.delete('ordinary')
  await access(path)

  const result = await f.runtime.remove('ordinary', id => id === 'ordinary')
  assert.equal(result.bytes, 11)
  assert.equal(f.locks.size, 0)
  assert.deepEqual(f.registry.archivedSessionIds, [])
  assert.deepEqual(f.deletions, ['ordinary'])
  await access(path)
  await access(previous)
})

test('cleanup preserves a foreign file, scheduled sessions and related sessions', async t => {
  const f = await fixture(t)
  const foreign = await f.add('foreign')
  await writeFile(join(dirname(foreign), 'notes.txt'), 'keep')
  await f.add('parent')
  await f.add('child', { parentSession: 'parent', origin: 'subagent' })
  await f.add('scheduled')
  await f.add('primary')
  await f.add('goal')
  f.goals.set('goal', goal('active'))
  f.schedules.push({ status: 'paused', target: { sessionId: 'scheduled' }, involvedSessionIds: [] })
  for (const id of ['foreign', 'parent', 'child', 'scheduled', 'primary', 'goal']) {
    await f.registry.archiveSession(id)
    assert.equal(await f.runtime.remove(id, () => true), null)
  }
  await access(foreign)
  assert.equal(f.locks.size, 0)
  assert.equal(f.registry.archivedSessionIds.length, 6)
})

test('an alternative persistence backend supports archive but disables erasure', async t => {
  const f = await fixture(t, { backend: 'different-backend' })
  await f.add('ordinary')
  assert.equal(f.runtime.deleteAvailable, false)
  const archived = await f.runtime.archive('ordinary', cutoff)
  assert.equal(archived.bytes, 6)
  assert.ok(Number.isFinite(archived.at))
  assert.equal(await f.runtime.remove('ordinary', () => true), null)
  assert.deepEqual(f.registry.archivedSessionIds, ['ordinary'])
  f.live.set('live-only', { header: { id: 'live-only' } })
  const rows = await f.runtime.list()
  assert.equal(rows.length, 2)
  assert.deepEqual(rows[1], { id: 'live-only', updatedAt: null, archived: false, protected: true, deletable: false })
})

test('the 0.3 persistence contract supports archive checks without private storage paths', async t => {
  const f = await fixture(t, { version: '0.3.0-rc.1', publicRuntime: true })
  const path = await f.add('ordinary')
  f.goals.set('ordinary', [{ type: 'session/test', time: +old }])
  delete f.persistence.locate
  delete f.persistence.root
  delete f.registry.enqueueOperation
  delete f.registry.requireState
  delete f.registry.setState

  const [listed] = await f.runtime.list()
  assert.equal(listed.updatedAt, +old)
  assert.equal(listed.protected, false)
  assert.equal(listed.deletable, false)
  assert.equal(f.runtime.deleteAvailable, false)
  const result = await f.runtime.archive('ordinary', cutoff)
  assert.equal(result.bytes, 6)
  assert.deepEqual(f.registry.archivedSessionIds, ['ordinary'])
  await access(path)
})

test('JSONL snapshots without eventCount scan once and cache activity by revision', async t => {
  const f = await fixture(t, { version: '0.3.0-rc.1', omitEventCount: true })
  const path = await f.add('uncounted')
  f.goals.set('uncounted', [
    { type: 'session/test', time: +old + 5 },
    { type: 'session/test', time: +old + 2 },
  ])

  const [first] = await f.runtime.list()
  assert.equal(first.updatedAt, +old + 5)
  assert.deepEqual(f.reads, [{ id: 'uncounted', args: [] }])

  await f.runtime.list()
  assert.equal(f.reads.length, 1)

  await writeFile(path, 'sample-with-a-new-revision')
  f.goals.set('uncounted', [{ type: 'session/test', time: +old + 10 }])
  const [changed] = await f.runtime.list()
  assert.equal(changed.updatedAt, +old + 10)
  assert.equal(f.reads.length, 2)
})

test('session file modification time never replaces the exact event time', async t => {
  const f = await fixture(t, { version: '0.3.0-rc.1', omitEventCount: true })
  const path = await f.add('event-clock')
  const eventTime = +old + 5
  const futureFileTime = eventTime + 365 * 24 * 60 * 60 * 1000
  f.goals.set('event-clock', [{ type: 'session/test', time: eventTime }])
  await utimes(path, new Date(futureFileTime), new Date(futureFileTime))

  const [row] = await f.runtime.list()
  assert.equal(row.updatedAt, eventTime)
})

test('runtime summary returns storage metadata while activity scanning is cold', async t => {
  const f = await fixture(t, { version: '0.3.0-rc.1', omitEventCount: true })
  await f.add('uncounted')
  f.goals.set('uncounted', [{ type: 'session/test', time: +old + 5 }])

  const cold = await f.runtime.summary()
  assert.equal(cold.activityPending, true)
  assert.equal(cold.items[0].sizeBytes, 6)
  assert.equal(cold.items[0].protected, true)
  assert.deepEqual(f.reads, [])

  await f.runtime.list()
  const warm = await f.runtime.summary()
  assert.equal(warm.activityPending, false)
  assert.equal(warm.activityError, false)
  assert.equal(warm.items[0].updatedAt, +old + 5)
  assert.equal(f.reads.length, 1)
})

test('cold settings summary resolves before an incomplete history read', async t => {
  let signalRead
  let releaseRead
  const readStarted = new Promise(resolve => { signalRead = resolve })
  const readGate = new Promise(resolve => { releaseRead = resolve })
  const f = await fixture(t, {
    version: '0.3.0-rc.1', omitEventCount: true,
    readGate: async () => { signalRead(); await readGate },
  })
  await f.add('slow-history')
  f.goals.set('slow-history', [{ type: 'session/test', time: +old + 5 }])

  const snapshot = await f.runtime.summary()
  assert.equal(snapshot.activityPending, true)
  assert.equal(snapshot.items[0].sizeBytes, 6)
  await readStarted
  const overlapping = await f.runtime.summary()
  assert.equal(overlapping.activityPending, true)
  assert.equal(f.listCalls(), 1)

  let closed = false
  const closing = f.runtime.close().then(() => { closed = true })
  await Promise.resolve()
  assert.equal(closed, false)
  releaseRead()
  await closing
  assert.equal(closed, true)
})

test('close waits for a summary metadata listing and prevents a post-close scan', async t => {
  let signalList
  let releaseList
  const listStarted = new Promise(resolve => { signalList = resolve })
  const listGate = new Promise(resolve => { releaseList = resolve })
  const f = await fixture(t, {
    version: '0.3.0-rc.1', omitEventCount: true,
    listGate: async () => { signalList(); await listGate },
  })
  await f.add('closing-session')
  const pendingSummary = f.runtime.summary()
  await listStarted

  let closed = false
  const closing = f.runtime.close().then(() => { closed = true })
  await Promise.resolve()
  assert.equal(closed, false)
  releaseList()
  const snapshot = await pendingSummary
  await closing
  assert.equal(snapshot.activityPending, true)
  assert.deepEqual(f.reads, [])
  assert.equal(closed, true)
})

test('close waits for a pending storage listing after the schedule lookup fails', async t => {
  const gate = Promise.withResolvers()
  const f = await fixture(t, {
    listGate: () => gate.promise,
    scheduleFailure: () => true,
  })
  await assert.rejects(f.runtime.list(), /schedule catalog unavailable/)
  assert.equal(f.listCalls(), 1)
  let closed = false
  const closing = f.runtime.close().then(() => { closed = true })
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(closed, false)
  gate.resolve()
  await closing
  assert.equal(closed, true)
  assert.deepEqual(f.reads, [])
})

test('close waits for a pending archive verification listing after schedule failure', async t => {
  let signalList
  let releaseList
  const listStarted = new Promise(resolve => { signalList = resolve })
  const listGate = new Promise(resolve => { releaseList = resolve })
  const f = await fixture(t, {
    listGate: async () => { signalList(); await listGate },
    scheduleFailure: () => true,
  })
  await f.add('archive-check')

  const archiving = f.runtime.archive('archive-check', cutoff)
  await listStarted
  await assert.rejects(archiving, /schedule catalog unavailable/)
  assert.equal(f.listCalls(), 1)

  let closed = false
  const closing = f.runtime.close().then(() => { closed = true })
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(closed, false)
  releaseList()
  await closing
  assert.equal(closed, true)
})

test('failed activity reads remain safely protected and are reported by the quick summary', async t => {
  const f = await fixture(t, {
    version: '0.3.0-rc.1', omitEventCount: true,
    readGate: async () => { throw new Error('unreadable history') },
  })
  await f.add('unreadable')

  const cold = await f.runtime.summary()
  assert.equal(cold.activityPending, true)
  assert.equal(cold.activityError, false)
  const [row] = await f.runtime.list()
  assert.equal(row.protected, true)

  const retry = await f.runtime.summary()
  assert.equal(retry.activityPending, true)
  assert.equal(retry.activityError, true)
})

test('explicit settings retry bypasses the cooldown once and joins an ongoing scan', async t => {
  t.mock.method(Date, 'now', () => cutoff)
  const gate = Promise.withResolvers()
  const f = await fixture(t, {
    version: '0.3.0-rc.1', omitEventCount: true,
    readGate: async () => {
      if (f.reads.length === 1) throw new Error('temporarily unreadable')
      await gate.promise
    },
  })
  await f.add('retry-session')
  const sweeper = createSweeper(f.runtime, { get: initialState })
  async function get(query = '') {
    const response = await settingsRoute(sweeper, new Request(`http://localhost/api/dsh-sweeper/settings${query}`))
    assert.equal(response.status, 200)
    return response.json()
  }

  await f.runtime.list()
  assert.equal((await get()).activityError, true)
  assert.equal(f.reads.length, 1)
  assert.equal((await get('?retryActivity=1')).activityPending, true)
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(f.reads.length, 2)
  assert.equal((await get('?retryActivity=1')).activityPending, true)
  assert.equal(f.reads.length, 2)
  gate.resolve()
  await f.runtime.list()
  const recovered = await get()
  assert.equal(recovered.activityPending, false)
  assert.equal(recovered.activityError, false)
  assert.equal(f.reads.length, 2)
  await sweeper.close()
})

test('background schedule failures surface an activity error and clear after recovery', async t => {
  let scheduleFails = true
  const f = await fixture(t, {
    version: '0.3.0-rc.1', omitEventCount: true,
    scheduleFailure: () => scheduleFails,
  })
  await f.add('retry-session')
  f.goals.set('retry-session', [{ type: 'session/test', time: +old + 5 }])

  const cold = await f.runtime.summary()
  assert.equal(cold.activityPending, true)
  await assert.rejects(f.runtime.list(), /schedule catalog unavailable/)
  const failed = await f.runtime.summary()
  assert.equal(failed.activityPending, true)
  assert.equal(failed.activityError, true)

  scheduleFails = false
  const rows = await f.runtime.list()
  assert.equal(rows[0].updatedAt, +old + 5)
  const recovered = await f.runtime.summary()
  assert.equal(recovered.activityPending, false)
  assert.equal(recovered.activityError, false)
})

test('backends without eventCount or a JSONL location retain the exact-read fallback', async t => {
  const f = await fixture(t, { backend: 'different-backend', publicRuntime: true, omitEventCount: true })
  await f.add('uncounted')
  const eventTime = cutoff + 1
  f.goals.set('uncounted', [{ type: 'session/test', time: eventTime }])

  const [row] = await f.runtime.list()
  assert.equal(row.updatedAt, eventTime)
  assert.deepEqual(f.reads, [{ id: 'uncounted', args: [] }])
})

test('registry and persistence capabilities gate native deletion, not a specific DSH build', async t => {
  const supported = await fixture(t, { publicRuntime: true, omitEventCount: true })
  assert.equal(supported.runtime.deleteAvailable, true)
  assert.match((await supported.runtime.withArchived(value => value)).token, /^[a-f0-9]{64}$/)
  await supported.add('ordinary')
  await supported.runtime.archive('ordinary', cutoff)
  assert.equal((await supported.runtime.remove('ordinary', () => true)).bytes, 6)
  assert.deepEqual(supported.deletions, ['ordinary'])
  for (const options of [{ noDelete: true }, { noCapabilities: true }]) {
    const unsupported = await fixture(t, options)
    assert.equal(unsupported.runtime.deleteAvailable, false)
    assert.equal(await unsupported.runtime.remove('ordinary', () => true), null)
  }
})

test('deletion rechecks eligibility after activity and history reads', async t => {
  for (const change of ['side', 'pin', 'live', 'schedule', 'revision', 'disabled', 'unarchive']) {
    let enabled = true
    const f = await fixture(t, { publicRuntime: true, readGate: async id => {
      if (change === 'side') f.live.set('side', { header: { id: 'side', origin: 'side', parentSession: id } })
      if (change === 'pin') f.registry.pinnedSessionIds.push(id)
      if (change === 'live') f.live.set(id, { header: { id } })
      if (change === 'schedule') f.schedules.push({ status: 'active', involvedSessionIds: [id] })
      if (change === 'revision') await writeFile(path, 'changed')
      if (change === 'disabled') enabled = false
      if (change === 'unarchive') f.registry.archivedSessionIds.splice(0)
    } })
    const path = await f.add('ordinary')
    await f.registry.archiveSession('ordinary')
    assert.equal(await f.runtime.remove('ordinary', () => enabled), null, change)
    assert.deepEqual(f.deletions, [], change)
  }
})

test('continuity detects an archive cycle yielding the same final ID set', async t => {
  const f = await fixture(t)
  await f.add('ordinary')
  await f.registry.archiveSession('ordinary')
  // rc.5 can retain an explicit undefined native transaction marker in memory.
  await f.registry.setState({ ...f.registry.requireState(), pendingMutation: undefined })
  const read = () => f.runtime.withArchived(snapshot => snapshot)
  const before = await read()
  assert.match(before.token, /^[a-f0-9]{64}$/)
  assert.deepEqual(await read(), before)
  await f.registry.setState({ ...f.registry.requireState(), archivedSessionIds: [] })
  await f.registry.archiveSession('ordinary')
  const after = await read()
  assert.deepEqual(after.archivedIds, before.archivedIds)
  assert.notEqual(after.token, before.token)
  await writeFile(f.globalPath, '{corrupt')
  assert.equal((await read()).token, null)
})
