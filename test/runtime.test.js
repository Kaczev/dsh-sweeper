import assert from 'node:assert/strict'
import { access, lstat, mkdir, mkdtemp, rename, rm, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { createRuntime } from '../src/runtime.js'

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
  const detached = []
  const emitted = []
  const middleware = new Map()
  let tail = Promise.resolve()
  let sequence = 0
  let state = { initialized: true, workspaceIds: [], archivedSessionIds: [], pinnedSessionIds: [] }

  async function setState(next) {
    const temp = join(domain, `temp-${sequence++}`)
    await writeFile(temp, JSON.stringify({ unit: { name: 'workspace', version: 2 }, global: next, tables: {} }))
    await rename(temp, globalPath)
    state = next
  }
  await setState(state)
  if (options.profileManifest) await writeFile(join(domain, 'package.json'), JSON.stringify(options.profileManifest))

  const unit = { path: globalPath, descriptor: { name: 'workspace', version: 2 } }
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
    list: () => [{ detachSession: async id => detached.push(id) }],
    enqueueOperation: enqueueRegistryOperation,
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
      const snapshot = { header, revision: `${stats.ino}:${stats.mtimeMs}:${stats.size}`, sizeBytes: stats.size,
        eventCount: (goals.get(id) ?? []).length }
      if (!options.publicRuntime) Object.assign(snapshot, { location, formatStatus: 'current' })
      return snapshot
    },
    async list() { return (await Promise.all([...headers.keys()].map(id => this.stat(id)))).filter(Boolean) },
    async open(id, mode) {
      if (mode === 'write') {
        if (locks.has(id)) throw Object.assign(new Error('held'), { name: 'SessionAlreadyOwnedError' })
        locks.add(id)
      }
      return {
        read: async (offset = 0, length) => ({ events: (goals.get(id) ?? []).slice(offset, length === undefined ? undefined : offset + length) }),
        close: async () => { if (mode === 'write') locks.delete(id) },
      }
    },
  }
  const services = {
    workspaceRegistry: registry,
    sessionPersistence: persistence,
    storageDomain: { get: name => name === 'workspace' ? { unit } : undefined },
    profileContext: options.profileManifest ? { installAnchor: join(domain, 'package.json') } : undefined,
    sessions: { list: () => [...live.values()], get: id => live.get(id) },
    schedule: { catalog: () => schedules },
  }
  const runtime = createRuntime({
    get: name => services[name],
    on: (name, handler) => middleware.set(name, handler),
    waterfall: (name, payload, fallback) => middleware.get(name)(payload, () =>
      activity.has(payload.sessionId) ? Promise.resolve([{ kind: 'test' }]) : fallback()),
    emit: (name, value) => emitted.push([name, value]),
    logger: { warn() {} },
  }, { version: options.profileManifest ? undefined : (options.version ?? '0.2.2-rc.5'),
    platform: 'win32', protectedSession: id => id === 'primary' })

  async function add(id, extra = {}) {
    const header = { id, createdAt: +old, ...extra }
    const { path } = persistence.locate(header)
    await mkdir(dirname(path), { recursive: true })
    await writeFile(path, 'sample')
    await utimes(path, old, old)
    headers.set(id, header)
    return path
  }
  return { runtime, registry, persistence, add, live, goals, locks, activity, schedules, detached, emitted, globalPath }
}

const goal = phase => [{ type: 'goal/change', data: { kind: 'goal/change', version: 1, operation: 'set', goal: { phase } } }]

async function missing(path) {
  await assert.rejects(access(path), { code: 'ENOENT' })
}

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

test('deletion uses a write claim, verifies policy by ID and commits native accounting', async t => {
  const f = await fixture(t)
  const path = await f.add('ordinary')
  const previous = join(dirname(path), 'session.v3.jsonl')
  await writeFile(previous, 'older')
  await f.registry.archiveSession('ordinary')
  const [record] = await f.runtime.list()
  assert.equal(record.sizeBytes, 11)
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
  assert.deepEqual(f.detached, ['ordinary'])
  assert.deepEqual(f.emitted, [['api-session/removed', 'ordinary']])
  await missing(path)
  await missing(previous)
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

test('the current Profile install manifest gates permanent deletion and continuity', async t => {
  const supported = await fixture(t, { profileManifest: { name: '@deepseek-ai/dsh', version: '0.2.2-rc.5' } })
  assert.equal(supported.runtime.deleteAvailable, true)
  assert.match((await supported.runtime.withArchived(value => value)).token, /^[a-f0-9]{64}$/)
  for (const profileManifest of [
    { name: '@deepseek-ai/dsh', version: '0.2.2-rc.6' },
    { name: 'another-package', version: '0.2.2-rc.5' },
  ]) {
    const unsupported = await fixture(t, { profileManifest })
    assert.equal(unsupported.runtime.deleteAvailable, false)
    assert.equal((await unsupported.runtime.withArchived(value => value)).token, null)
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
