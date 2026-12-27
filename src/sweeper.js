import {
  addBytes, archiveReady, chartDays, clockFor, DAY_MS, deleteReady, measured,
  needsConfirmation, parseConfig, parseState, pruneBuckets, recordBytes, sameConfig, triggerAt,
} from './policy.js';

const STATS_TTL_MS = 15_000;

export class SettingsError extends Error {
  constructor(status, code) {
    super(code);
    this.status = status;
    this.code = code;
  }
}

export function createSweeper(runtime, global, { now = Date.now, warn = () => {} } = {}) {
  let state = global.get();
  let mutationTail = Promise.resolve();
  let scan = null;
  let reading = null;
  let cached = null;
  let generation = 0;
  let stop = false;
  let needsObservation = true;
  let clockFault = false;
  let lastError = null;
  const pendingClocks = new Map();
  const observedThisActivation = new Set();

  function changeClock(id, value) {
    const ticket = {};
    pendingClocks.set(id, ticket);
    invalidate();
    return mutate((draft) => {
      if (value) {
        Object.defineProperty(draft.clocks, id, {
          value, enumerable: true, configurable: true, writable: true,
        });
      } else {
        if (!clockFor(draft, id) && draft.checkpoint === null) return false;
        delete draft.clocks[id];
      }
      draft.checkpoint = null;
    }).then(() => {
      if (value) observedThisActivation.add(id);
      else observedThisActivation.delete(id);
    }).finally(() => {
      if (pendingClocks.get(id) === ticket) pendingClocks.delete(id);
    });
  }

  function mutate(change) {
    const task = mutationTail.then(async () => {
      const draft = structuredClone(state);
      if (change(draft) === false) return;
      try {
        await global.set(parseState(draft));
      } catch (error) {
        // A write with unknown outcome may have reached disk. Do not rely on any
        // previous archive clock until an authoritative re-observation commits.
        needsObservation = true;
        clockFault = true;
        throw error;
      }
      state = draft;
    });
    mutationTail = task.catch(() => {});
    return task;
  }

  function invalidate() {
    generation += 1;
    cached = null;
  }

  async function rows(fresh = false) {
    if (!fresh && cached && now() >= cached.at && now() - cached.at < STATS_TTL_MS) return cached;
    const startGeneration = generation;
    if (reading?.generation === startGeneration) return reading.promise;
    const promise = Promise.resolve().then(() => runtime.list()).then((items) => {
      const result = { items, at: now() };
      if (generation === startGeneration) cached = result;
      return result;
    }).finally(() => {
      if (reading?.promise === promise) reading = null;
    });
    reading = { generation: startGeneration, promise };
    return promise;
  }

  // Called within native archive/unarchive's queue. These handlers never enter
  // the registry queue again, only the independent storage-domain write queue.
  const archived = (id) => changeClock(id, { at: now(), source: 'event' });
  const unarchiving = (id) => changeClock(id, null);

  async function observeArchives() {
    await runtime.withArchived(async ({ archivedIds, token }) => {
      const at = now();
      let recovered = false;
      await mutate((draft) => {
        const reset = clockFault || (needsObservation && (!token || token !== draft.checkpoint));
        let dirty = token !== draft.checkpoint;
        if (reset) {
          for (const id of Object.keys(draft.clocks)) {
            if (clockFault || !observedThisActivation.has(id)) delete draft.clocks[id];
          }
          dirty = true;
        }
        const current = new Set(archivedIds);
        for (const id of Object.keys(draft.clocks)) {
          if (!current.has(id)) {
            delete draft.clocks[id];
            dirty = true;
          }
        }
        for (const id of current) {
          if (!clockFor(draft, id)) {
            Object.defineProperty(draft.clocks, id, {
              value: { at, source: 'observed' }, enumerable: true, configurable: true, writable: true,
            });
            dirty = true;
          }
        }
        draft.checkpoint = token;
        recovered = true;
        return dirty;
      });
      if (recovered) {
        needsObservation = false;
        clockFault = false;
      }
    });
  }

  function stillDelete(id) {
    return !stop && !pendingClocks.has(id) && !needsObservation && !clockFault && runtime.deleteAvailable && state.config.deleteOn &&
      Boolean(deleteReady(clockFor(state, id), state.config, now()));
  }

  async function run() {
    if (stop) return;
    lastError = null;
    let changed = false;
    try {
      await observeArchives();
      const config = state.config;
      if (!config.archiveOn && (!config.deleteOn || !runtime.deleteAvailable)) return;
      const { items } = await rows(true);
      const checkAt = now();
      for (const row of items) {
        if (stop) break;
        try {
          if (config.archiveOn && state.config.archiveOn && archiveReady(row, config, checkAt)) {
            const cutoff = Math.min(checkAt - config.archiveDays * DAY_MS, now() - state.config.archiveDays * DAY_MS);
            const result = await runtime.archive(row.id, cutoff, (updatedAt) =>
              !stop && state.config.archiveOn && (updatedAt === undefined || now() >= triggerAt(updatedAt, state.config.archiveDays)));
            if (result) {
              changed = true;
              invalidate();
              await mutate((draft) => recordBytes(draft, 'archiveBytes', result.at, result.bytes));
            }
          } else if (config.deleteOn && row.archived && !row.protected && row.deletable && stillDelete(row.id)) {
            const result = await runtime.remove(row.id, stillDelete);
            if (result) {
              changed = true;
              invalidate();
              await mutate((draft) => {
                delete draft.clocks[row.id];
                draft.checkpoint = null;
                recordBytes(draft, 'deleteBytes', result.at, result.bytes);
              });
            }
          }
        } catch (error) {
          lastError = 'partial-sweep';
          warn('Sweeper skipped a failed operation', error);
          if (clockFault) break;
        }
      }
      if (changed && !stop) await observeArchives();
    } catch (error) {
      lastError = 'sweep-failed';
      warn('Sweeper scan failed', error);
    } finally {
      if (!stop && !clockFault) {
        try {
          await mutate((draft) => {
            draft.lastRunAt = now();
            pruneBuckets(draft.buckets, draft.lastRunAt);
          });
        } catch (error) {
          lastError = 'sweep-failed';
          warn('Sweeper could not commit scan state', error);
        }
      }
    }
  }

  function tick() {
    if (!scan && !stop) {
      scan = run().finally(() => { scan = null; });
    }
    return scan ?? Promise.resolve();
  }

  async function snapshot({ retryActivity = false } = {}) {
    const sample = typeof runtime.summary === 'function' ? await runtime.summary({ retryActivity }) : await rows();
    const stamp = now();
    const config = { ...state.config };
    const activityPending = sample.activityPending === true;
    const activityError = sample.activityError === true;
    let totalBytes = 0;
    let unmeasured = 0;
    let archiveEligible = 0;
    let deleteEligible = 0;
    let legacyObserved = 0;
    for (const row of sample.items) {
      if (measured(row.sizeBytes)) totalBytes = addBytes(totalBytes, row.sizeBytes);
      else unmeasured += 1;
      if (!activityPending && archiveReady(row, config, stamp)) archiveEligible += 1;
      if (row.archived) {
        const clock = clockFor(state, row.id);
        if (!clock || clock.source === 'observed') legacyObserved += 1;
        if (!activityPending && !needsObservation && !clockFault && row.deletable && !row.protected && deleteReady(clock, config, stamp)) deleteEligible += 1;
      }
    }
    return {
      config, totalBytes, unmeasured, sessionCount: sample.items.length,
      archiveEligible: activityPending ? null : archiveEligible,
      deleteEligible: activityPending ? null : deleteEligible,
      activityPending, activityError, legacyObserved, deleteAvailable: runtime.deleteAvailable,
      days: chartDays(state.buckets, stamp), statsMeasuredAt: new Date(sample.at).toISOString(),
      lastRunAt: state.lastRunAt === null ? null : new Date(state.lastRunAt).toISOString(),
      error: clockFault ? 'sweep-failed' : lastError,
    };
  }

  async function save(body) {
    let config, base;
    try {
      config = parseConfig(body?.config);
      base = parseConfig(body?.baseConfig);
      if (body.confirmed !== undefined && typeof body.confirmed !== 'boolean') throw new TypeError('Invalid confirmation');
    } catch {
      throw new SettingsError(400, 'invalid-settings');
    }
    await mutate((draft) => {
      if (!sameConfig(draft.config, base)) throw new SettingsError(409, 'conflict');
      if (config.deleteOn && !runtime.deleteAvailable && (!base.deleteOn || config.deleteDays !== base.deleteDays)) {
        throw new SettingsError(409, 'deletion-unavailable');
      }
      if (needsConfirmation(draft.config, config) && body.confirmed !== true) throw new SettingsError(400, 'confirmation-required');
      if (sameConfig(draft.config, config)) return false;
      draft.config = config;
    });
  }

  async function close() {
    stop = true;
    await scan;
    await mutationTail;
    await runtime.close?.();
  }

  return { archived, unarchiving, snapshot, save, tick, close, invalidate };
}
