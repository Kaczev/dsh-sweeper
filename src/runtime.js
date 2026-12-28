import { AsyncLocalStorage } from 'node:async_hooks'
import { createHash } from 'node:crypto'
import { lstat, open, readdir, realpath } from 'node:fs/promises'
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { isDeepStrictEqual } from 'node:util'

const ACTIVITY_RETRY_DELAY_MS = 3_000
const generationName = /^session(?:\.v[1-9]\d*)?\.jsonl(?:\.zstd)?$/
const vetoArchive = Symbol('sweeper archive veto')

function identity(stats) {
  return [stats.dev, stats.ino, stats.size, stats.mtimeNs, stats.ctimeNs, stats.birthtimeNs].join(':')
}

function hasGoal(events) {
  for (let index = events.length - 1; index >= 0; index--) {
    const event = events[index]
    if (event.type !== 'goal/change') continue
    const data = event.data
    if (data?.kind !== 'goal/change' || data.version !== 1) return true
    if (data.operation === 'clear') return false
    return data.goal?.phase !== 'complete'
  }
  return false
}

async function verifiedDirectory(path) {
  const entry = await lstat(path)
  return entry.isDirectory() && !entry.isSymbolicLink() && await realpath(path) === path
}

async function inspectedFiles(persistence, snapshot) {
  const expected = persistence.locate(snapshot.header)
  if (expected?.kind !== 'jsonl' || (snapshot.location && expected.path !== snapshot.location.path)) return null
  const root = persistence.root
  const path = expected.path
  if (!isAbsolute(path) || path !== resolve(path) || !generationName.test(basename(path))) return null
  const parts = relative(root, path).split(sep)
  if (parts.length !== 3 || parts.some(part => !part || part === '..' || part === '.') || join(root, ...parts) !== path) return null
  const parent = dirname(path)
  try {
    if (!await verifiedDirectory(root) || !await verifiedDirectory(dirname(parent)) || !await verifiedDirectory(parent)) return null
    const entries = await readdir(parent, { withFileTypes: true })
    const compressed = path.endsWith('.zstd')
    if (entries.some(entry => !entry.isFile() || !generationName.test(entry.name)
      || entry.name.endsWith('.zstd') !== compressed)) return null
    let bytes = 0
    for (const entry of entries) {
      const filePath = join(parent, entry.name)
      const stats = await lstat(filePath, { bigint: true })
      if (!stats.isFile() || stats.nlink !== 1n || await realpath(filePath) !== filePath) return null
      bytes += Number(stats.size)
    }
    if (!Number.isSafeInteger(bytes) || !entries.length) return null
    return { bytes }
  } catch (error) {
    if (error?.code === 'ENOENT') return null
    throw error
  }
}

async function lastEventTime(persistence, snapshot) {
  const eventCount = snapshot.eventCount;
  if (eventCount === 0) return null;
  const tailOffset = Number.isSafeInteger(eventCount) && eventCount > 0 ? eventCount - 1 : null;
  const handle = await persistence.open(snapshot.header.id, 'read');
  try {
    const { events } = tailOffset === null ? await handle.read() : await handle.read(tailOffset, 1);
    let latest = null;
    for (const event of events) {
      if (Number.isFinite(event.time)) latest = Math.max(latest ?? event.time, event.time);
    }
    return latest;
  } finally {
    await handle.close();
  }
}

export function createRuntime(ctx, options = {}) {
  const registry = ctx.get('workspaceRegistry')
  const persistence = ctx.get('sessionPersistence')
  const nativeQueue = typeof registry?.enqueueOperation === 'function'
  const deleteAvailable = typeof registry?.deleteSession === 'function'
    && typeof persistence?.capabilities === 'function' && persistence.capabilities().delete === true
  // Local JSONL directories may contain unrelated files. Inspect only on admission;
  // the registry owns deletion, locking, cache invalidation and notifications.
  const inspectLocal = typeof persistence?.locate === 'function'
    && typeof persistence.root === 'string' && isAbsolute(persistence.root)
  const candidates = new AsyncLocalStorage()
  const log = ctx.logger
  // JSONL exposes no activity timestamp; reuse exact scans only for unchanged revisions.
  const activityCache = new Map()
  let activityRefresh = null
  let activityListingPromise = null
  let activityError = false
  let activityRetryAfter = 0
  let closing = false
  const activeReads = new Set()

  function snapshots() {
    return persistence.list()
  }

  function cachedActivity(snapshot) {
    const id = snapshot.header.id
    const entry = activityCache.get(id)
    if (!entry || entry.revision !== snapshot.revision || entry.identity !== (persistence.identity ?? persistence)) return null
    activityCache.delete(id)
    activityCache.set(id, entry)
    return entry
  }

  function pruneActivityCache(all) {
    const visible = new Set(all.map(({ header }) => header.id))
    for (const id of activityCache.keys()) {
      if (!visible.has(id)) activityCache.delete(id)
    }
  }

  async function activityTime(snapshot) {
    const cached = cachedActivity(snapshot)
    if (cached) return cached.value
    const value = await lastEventTime(persistence, snapshot)
    const id = snapshot.header.id
    activityCache.delete(id)
    activityCache.set(id, { identity: persistence.identity ?? persistence, revision: snapshot.revision, value })
    return value
  }

  function related(all, live) {
    const ids = new Set()
    for (const { header } of [...all, ...live]) {
      if (header.parentSession) {
        ids.add(header.parentSession)
        ids.add(header.id)
      }
      if (header.origin === 'subagent' || header.origin === 'side' || header.isSeeded) ids.add(header.id)
    }
    return ids
  }

  async function scheduled() {
    const facility = ctx.get('schedule')
    if (!facility) return new Set()
    const ids = new Set()
    for (const entry of await facility.catalog()) {
      if (entry.status === 'ended' && !entry.executionActive) continue
      if (entry.target?.sessionId) ids.add(entry.target.sessionId)
      for (const id of entry.involvedSessionIds) ids.add(id)
    }
    return ids
  }

  function immediatelyProtected(id) {
    return registry.pinnedSessionIds.includes(id) || Boolean(ctx.get('sessions')?.get(id))
      || options.protectedSession?.(id) === true
  }

  async function currentRecord(snapshot, archived, protectedIds, schedules, strict = false) {
    const { header } = snapshot
    let updatedAt = Number.isFinite(header.createdAt) ? header.createdAt : null
    const sizeBytes = snapshot.sizeBytes
    let activityReadable = true
    try {
      const eventTime = await activityTime(snapshot)
      if (eventTime !== null) updatedAt = Math.max(updatedAt ?? eventTime, eventTime)
    } catch (error) {
      activityReadable = false
      if (strict) throw error
    }
    return {
      id: header.id, updatedAt, archived: archived.has(header.id), sizeBytes,
      protected: immediatelyProtected(header.id) || protectedIds.has(header.id) || schedules.has(header.id)
        || !activityReadable || updatedAt === null || !Number.isFinite(updatedAt),
      deletable: deleteAvailable && snapshot.revision != null,
    }
  }

  async function recordsFrom(all, schedules, live) {
    const archived = new Set(registry.archivedSessionIds)
    const protectedIds = related(all, live)
    const seen = new Set(all.map(({ header }) => header.id))
    const result = []
    // Bound directory reads even when the storage contains thousands of sessions.
    for (let offset = 0; offset < all.length; offset += 8) {
      const batch = all.slice(offset, offset + 8)
      result.push(...await Promise.all(batch.map(snapshot => currentRecord(snapshot, archived, protectedIds, schedules))))
    }
    for (const { header } of live) {
      if (seen.has(header.id)) continue
      seen.add(header.id)
      result.push({ id: header.id, updatedAt: null, archived: archived.has(header.id), protected: true, deletable: false })
    }
    return result
  }

  async function trackRead(operation) {
    activeReads.add(operation)
    try {
      return await operation
    } finally {
      activeReads.delete(operation)
    }
  }

  async function refreshActivity(listed) {
    if (closing) throw new Error('Sweeper runtime is closing')
    if (activityRefresh) return activityRefresh
    const listing = listed ? Promise.resolve(listed) : snapshots()
    const promise = (async () => {
      // Promise.all can reject before its sibling finishes; close must still drain both reads.
      const [all, schedules] = await Promise.all([trackRead(listing), trackRead(scheduled())])
      const live = ctx.get('sessions')?.list() ?? []
      pruneActivityCache(all)
      const items = await recordsFrom(all, schedules, live)
      activityError = all.some((snapshot) => cachedActivity(snapshot) === null)
      activityRetryAfter = activityError ? Date.now() + ACTIVITY_RETRY_DELAY_MS : 0
      return items
    })().catch((error) => {
      activityError = true
      activityRetryAfter = Date.now() + ACTIVITY_RETRY_DELAY_MS
      throw error
    }).finally(() => {
      if (activityRefresh === promise) {
        activityRefresh = null
        activityListingPromise = null
      }
    })
    activityRefresh = promise
    activityListingPromise = listing
    return promise
  }

  async function list() {
    return refreshActivity()
  }

  function pendingSummary(all, live) {
    const archived = new Set(registry.archivedSessionIds)
    const seen = new Set()
    const items = all.map(({ header, sizeBytes }) => {
      seen.add(header.id)
      return { id: header.id, updatedAt: null, archived: archived.has(header.id), sizeBytes, protected: true, deletable: false }
    })
    for (const { header } of live) {
      if (seen.has(header.id)) continue
      seen.add(header.id)
      items.push({ id: header.id, updatedAt: null, archived: archived.has(header.id), protected: true, deletable: false })
    }
    return { items, at: Date.now(), activityPending: true, activityError }
  }

  async function summaryData({ retryActivity = false } = {}) {
    if (closing) return pendingSummary([], [])
    const all = await (activityRefresh ? activityListingPromise : snapshots())
    const live = ctx.get('sessions')?.list() ?? []
    if (closing) return pendingSummary(all, live)
    pruneActivityCache(all)
    const complete = all.every((snapshot) => cachedActivity(snapshot) !== null)
    if (complete) return {
      items: await recordsFrom(all, await scheduled(), live), at: Date.now(),
      activityPending: false, activityError: false,
    }

    // Return storage totals immediately; activity-dependent counts stay unknown until the sweep fills the cache.
    if (!closing && (retryActivity || Date.now() >= activityRetryAfter)) {
      void refreshActivity(all).catch((error) => log.warn('Sweeper activity scan failed', error))
    }
    return pendingSummary(all, live)
  }

  function summary(options) {
    return trackRead(summaryData(options))
  }

  async function verify(id) {
    const [all, schedules] = await Promise.all([trackRead(snapshots()), trackRead(scheduled())])
    const snapshot = all.find(value => value.header.id === id)
    if (!snapshot) return null
    const live = ctx.get('sessions')?.list() ?? []
    const record = await currentRecord(snapshot, new Set(registry.archivedSessionIds), related(all, live), schedules, true)
    return { record, snapshot }
  }

  ctx.on('workspace/session-activity', async ({ sessionId }, next) => {
    const activity = await next()
    const candidate = candidates.getStore()
    if (!candidate || candidate.id !== sessionId || activity.length > 0) return activity
    const observed = await verify(sessionId)
    const { record } = observed ?? {}
    if (!record || record.archived || record.protected || record.updatedAt > candidate.cutoffMs) throw vetoArchive
    const handle = await persistence.open(sessionId, 'read')
    let updatedAt = record.updatedAt
    try {
      const { events } = await handle.read()
      if (hasGoal(events)) throw vetoArchive
      for (const event of events) {
        if (Number.isFinite(event.time)) updatedAt = Math.max(updatedAt, event.time)
      }
    } finally {
      await handle.close()
    }
    const fresh = await persistence.stat(sessionId)
    if (!fresh || fresh.revision !== observed.snapshot.revision || updatedAt > candidate.cutoffMs
      || immediatelyProtected(sessionId) || !candidate.stillEnabled(updatedAt)) throw vetoArchive
    candidate.admitted = { at: Date.now(), bytes: record.sizeBytes }
    return activity
  }, { prepend: true })

  async function archive(id, cutoffMs, stillEnabled = () => true) {
    if (!Number.isFinite(cutoffMs)) return null
    const candidate = { id, cutoffMs, stillEnabled, admitted: null }
    try {
      await candidates.run(candidate, () => registry.archiveSession(id))
      return candidate.admitted
    } catch (error) {
      if (error === vetoArchive || error?.name === 'WorkspaceActiveSessionError'
        || error?.name === 'WorkspaceUnknownSessionError') return null
      throw error
    }
  }

  async function archiveContinuityToken() {
    if (!nativeQueue) return null
    try {
      const unit = ctx.get('storageDomain')?.get('workspace')?.unit
      if (unit?.descriptor?.name !== 'workspace' || ![2, 3].includes(unit.descriptor.version)) return null
      const path = unit.path
      if (typeof path !== 'string' || !isAbsolute(path) || basename(path) !== 'workspace.json'
        || !await verifiedDirectory(dirname(path))) return null
      const pathEntry = await lstat(path, { bigint: true })
      if (!pathEntry.isFile() || pathEntry.nlink !== 1n || await realpath(path) !== path) return null
      const handle = await open(path, 'r')
      try {
        const before = await handle.stat({ bigint: true })
        const bytes = await handle.readFile()
        const after = await handle.stat({ bigint: true })
        const current = await lstat(path, { bigint: true })
        if (!current.isFile() || identity(before) !== identity(pathEntry) || identity(before) !== identity(after)
          || identity(before) !== identity(current)) return null
        const decoded = JSON.parse(bytes.toString('utf8'))
        // Memory can retain undefined optional keys that JSON omits.
        // Check the relevant IDs; hash the full document and its file identity.
        if (decoded?.unit?.name !== 'workspace' || decoded.unit.version !== unit.descriptor.version
          || decoded.global?.pendingMutation !== undefined
          || !Array.isArray(decoded.global?.archivedSessionIds)
          || !isDeepStrictEqual(decoded.global.archivedSessionIds, registry.archivedSessionIds)) return null
        return createHash('sha256').update(path).update('\0').update(identity(before)).update('\0').update(bytes).digest('hex')
      } finally {
        await handle.close()
      }
    } catch {
      return null
    }
  }

  async function withArchived(callback) {
    const read = async () => callback({ archivedIds: [...registry.archivedSessionIds], token: await archiveContinuityToken() })
    return nativeQueue ? registry.enqueueOperation(read) : read()
  }

  async function close() {
    closing = true
    await Promise.allSettled([...activeReads, activityRefresh])
  }

  async function remove(id, stillEligible) {
    if (!deleteAvailable || typeof stillEligible !== 'function') return null
    const eligible = () => !closing && registry.archivedSessionIds.includes(id) && !immediatelyProtected(id) && stillEligible(id)
    if (!eligible()) return null
    try {
      const initial = await verify(id)
      if (!initial?.record.archived || initial.record.protected || !initial.record.deletable || !eligible()) return null
      const handle = await persistence.open(id, 'read')
      try {
        if (hasGoal((await handle.read()).events)) return null
      } finally {
        await handle.close()
      }
      const inspected = inspectLocal ? await inspectedFiles(persistence, initial.snapshot) : null
      if (inspectLocal && !inspected) return null
      // Native deletion stops even active sessions and cascades to descendants.
      // Check activity ourselves, then refresh both stored and live relationships.
      const activity = await ctx.waterfall('workspace/session-activity', { sessionId: id }, () => Promise.resolve([]))
      if (activity.length > 0 || !eligible()) return null
      const fresh = await verify(id)
      if (!fresh?.record.archived || fresh.record.protected || !fresh.record.deletable
        || fresh.snapshot.revision !== initial.snapshot.revision || !eligible()) return null
      // Never hold the registry queue here: deleteSession re-enters it on commit.
      const deleted = await registry.deleteSession(id)
      if (!deleted.includes(id)) return null
      activityCache.delete(id)
      return { at: Date.now(), bytes: inspected?.bytes ?? fresh.record.sizeBytes }
    } catch (error) {
      if (['SessionAlreadyOwnedError', 'SessionPersistenceNotFoundError', 'WorkspaceUnknownSessionError',
        'WorkspaceSessionDeleteOriginError', 'WorkspaceSessionReleaseTimeoutError'].includes(error?.name)) return null
      throw error
    }
  }

  // Manual deletion explicitly permits active work. Never use it for timed cleanup.
  async function removeNow(id) {
    if (typeof id !== 'string' || !id || id !== id.trim() || id.length > 512 || /[\\/\x00-\x1f\x7f]/.test(id) || !/[\p{L}\p{N}]/u.test(id)) return { error: 'invalid' }
    if (closing || !deleteAvailable) return { error: 'unsupported' }
    if (options.protectedSession?.(id)) return { error: 'protectedSession' }
    try {
      const deleted = await registry.deleteSession(id)
      for (const key of deleted) activityCache.delete(key)
      return deleted.includes(id) ? { sessionId: id, count: deleted.length } : { error: 'deleteFailed' }
    } catch (error) {
      switch (error?.name) {
        case 'WorkspaceUnknownSessionError': return { error: 'missing' }
        case 'WorkspaceSessionDeleteOriginError': return { error: 'childSession' }
        case 'SessionAlreadyOwnedError':
        case 'WorkspaceSessionReleaseTimeoutError': return { error: 'occupied' }
        default:
          log?.warn('Manual deletion failed: %s', error)
          return { error: 'deleteFailed' }
      }
    }
  }

  return { list, summary, close, archive, remove, removeNow, deleteAvailable, withArchived, archiveContinuityToken }
}
