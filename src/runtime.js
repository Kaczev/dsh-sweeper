import { AsyncLocalStorage } from 'node:async_hooks'
import { createHash } from 'node:crypto'
import { lstat, open, readdir, realpath, rmdir, unlink } from 'node:fs/promises'
import { readFileSync } from 'node:fs'
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { isDeepStrictEqual } from 'node:util'

const supportedVersion = '0.2.2-rc.5'
const generationName = /^session(?:\.v[1-4])?\.jsonl(?:\.zstd)?$/
const vetoArchive = Symbol('sweeper archive veto')

function installedVersion(ctx) {
  try {
    // Use the launcher's manifest, just as the rc.5 plugin manager does.
    const anchor = ctx.get('profileContext')?.installAnchor
    if (typeof anchor !== 'string' || !isAbsolute(anchor) || basename(anchor) !== 'package.json') return undefined
    const manifest = JSON.parse(readFileSync(anchor, 'utf8'))
    return manifest.name === '@deepseek-ai/dsh' ? manifest.version : undefined
  } catch {
    return undefined
  }
}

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
  if (snapshot?.location?.kind !== 'jsonl' || snapshot.formatStatus !== 'current') return null
  const expected = persistence.locate(snapshot.header)
  if (expected?.kind !== 'jsonl' || expected.path !== snapshot.location.path) return null
  const root = persistence.root
  const path = expected.path
  if (!isAbsolute(path) || path !== resolve(path) || !/^session\.v4\.jsonl(?:\.zstd)?$/.test(basename(path))) return null
  const parts = relative(root, path).split(sep)
  if (parts.length !== 3 || parts.some(part => !part || part === '..' || part === '.') || join(root, ...parts) !== path) return null
  const parent = dirname(path)
  try {
    if (!await verifiedDirectory(root) || !await verifiedDirectory(dirname(parent)) || !await verifiedDirectory(parent)) return null
    const entries = await readdir(parent, { withFileTypes: true })
    const compressed = path.endsWith('.zstd')
    if (entries.some(entry => !entry.isFile() || !generationName.test(entry.name)
      || entry.name.endsWith('.zstd') !== compressed)) return null
    const files = []
    let bytes = 0
    for (const entry of entries.sort((left, right) => left.name.localeCompare(right.name))) {
      const filePath = join(parent, entry.name)
      const stats = await lstat(filePath, { bigint: true })
      if (!stats.isFile() || stats.nlink !== 1n || await realpath(filePath) !== filePath) return null
      bytes += Number(stats.size)
      files.push({ path: filePath, revision: identity(stats) })
    }
    if (!Number.isSafeInteger(bytes) || !files.some(file => file.path === path)) return null
    return { path, parent, files, bytes }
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
  const supportedRuntime = (options.version ?? installedVersion(ctx)) === supportedVersion
  const platform = options.platform ?? process.platform
  const nativeQueue = supportedRuntime && typeof registry?.enqueueOperation === 'function'
  const jsonl = supportedRuntime && persistence?.name === 'session-persistence-jsonl'
    && typeof persistence.locate === 'function'
    && typeof persistence.root === 'string'
    && isAbsolute(persistence.root)
  const deleteAvailable = nativeQueue && jsonl && platform === 'win32'
    && (process.platform !== 'win32' || /^[a-z]:[\\/]/i.test(persistence.root))
    && typeof registry.requireState === 'function' && typeof registry.setState === 'function'
  const candidates = new AsyncLocalStorage()
  const log = ctx.logger

  function snapshots() {
    return persistence.list()
  }

  function related(all, live) {
    const ids = new Set()
    for (const { header } of [...all, ...live]) {
      if (header.parentSession) {
        ids.add(header.parentSession)
        ids.add(header.id)
      }
      if (header.origin === 'subagent' || header.isSeeded) ids.add(header.id)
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
    let sizeBytes = snapshot.sizeBytes
    let inspected = null
    let activityReadable = true
    try {
      const eventTime = await lastEventTime(persistence, snapshot)
      if (eventTime !== null) updatedAt = Math.max(updatedAt ?? eventTime, eventTime)
    } catch (error) {
      activityReadable = false
      if (strict) throw error
    }
    if (jsonl && snapshot.location?.kind === 'jsonl') {
      try {
        const info = await lstat(snapshot.location.path)
        if (info.isFile()) updatedAt = Math.max(updatedAt ?? info.mtimeMs, info.mtimeMs)
        inspected = await inspectedFiles(persistence, snapshot)
        if (inspected) sizeBytes = inspected.bytes
      } catch (error) {
        if (strict && error?.code !== 'ENOENT') throw error
      }
    }
    return {
      id: header.id, updatedAt, archived: archived.has(header.id), sizeBytes,
      protected: immediatelyProtected(header.id) || protectedIds.has(header.id) || schedules.has(header.id)
        || !activityReadable || updatedAt === null || !Number.isFinite(updatedAt),
      deletable: Boolean(deleteAvailable && inspected),
    }
  }

  async function list() {
    const [all, schedules] = await Promise.all([snapshots(), scheduled()])
    const live = ctx.get('sessions')?.list() ?? []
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

  async function verify(id) {
    const [all, schedules] = await Promise.all([snapshots(), scheduled()])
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
      if (unit?.descriptor?.name !== 'workspace' || unit.descriptor.version !== 2) return null
      // The rc.5 workspace spec defaults to the JSON backend's single document.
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
        // rc.5 can retain undefined optional keys in memory that JSON omits.
        // Check the relevant IDs; hash the full document and its file identity.
        if (decoded?.unit?.name !== 'workspace' || decoded.unit.version !== 2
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

  async function finishRemoval(id) {
    for (const workspace of registry.list()) await workspace.detachSession(id)
    const state = registry.requireState()
    await registry.setState({ ...state, archivedSessionIds: state.archivedSessionIds.filter(value => value !== id) })
    for (const cache of ['headers', 'sessionPaths', 'missingSessionPaths', 'invalidSessionPaths']) registry[cache]?.delete(id)
    // Projection cache failure cannot undo the committed deletion.
    try {
      await ctx.get('sessionProjectionCache')?.requireTable()?.delete(id)
    } catch (error) {
      log.warn('Sweeper could not clear a deleted session projection: %s', error)
    }
    try {
      ctx.emit('api-session/removed', id)
    } catch (error) {
      log.warn('Sweeper could not notify clients of a deleted session: %s', error)
    }
  }

  async function remove(id, stillEligible) {
    if (!deleteAvailable || typeof stillEligible !== 'function' || !stillEligible(id)) return null
    return registry.enqueueOperation(async () => {
      if (!registry.archivedSessionIds.includes(id) || immediatelyProtected(id) || !stillEligible(id)) return null
      const initial = await verify(id)
      if (!initial?.record.archived || initial.record.protected || !initial.record.deletable || !stillEligible(id)) return null
      let handle
      try {
        handle = await persistence.open(id, 'write')
      } catch (error) {
        if (error?.name === 'SessionAlreadyOwnedError' || error?.name === 'SessionPersistenceNotFoundError') return null
        throw error
      }
      try {
        if (hasGoal((await handle.read()).events)) return null
        const fresh = await verify(id)
        if (!fresh?.record.archived || fresh.record.protected || !fresh.record.deletable
          || fresh.snapshot.revision !== initial.snapshot.revision || !stillEligible(id)) return null
        // Clear only known, verified concrete artifacts. The current generation stays
        // visible until the last unlink, so a partial file-system failure remains retryable.
        const confirmed = await inspectedFiles(persistence, fresh.snapshot)
        if (!confirmed || !stillEligible(id) || immediatelyProtected(id)) return null
        const activity = await ctx.waterfall('workspace/session-activity', { sessionId: id }, () => Promise.resolve([]))
        if (activity.length > 0) return null
        const ordered = [...confirmed.files.filter(file => file.path !== confirmed.path),
          confirmed.files.find(file => file.path === confirmed.path)]
        for (const file of ordered) {
          if (!stillEligible(id) || immediatelyProtected(id)) return null
          const stats = await lstat(file.path, { bigint: true })
          if (!stats.isFile() || stats.nlink !== 1n || identity(stats) !== file.revision
            || !await verifiedDirectory(confirmed.parent) || await realpath(file.path) !== file.path
            || !stillEligible(id) || immediatelyProtected(id)) return null
          await unlink(file.path)
        }
        try {
          await rmdir(confirmed.parent)
        } catch (error) {
          if (error?.code !== 'ENOENT') log.warn('Sweeper could not remove an empty session directory: %s', error)
        }
        await finishRemoval(id)
        return { at: Date.now(), bytes: confirmed.bytes }
      } finally {
        await handle.close()
      }
    })
  }

  return { list, archive, remove, deleteAvailable, withArchived, archiveContinuityToken }
}
