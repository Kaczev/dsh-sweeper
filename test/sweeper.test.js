import test from 'node:test';
import assert from 'node:assert/strict';
import { DAY_MS, DEFAULT_CONFIG, initialState, triggerAt } from '../src/policy.js';
import { createSweeper } from '../src/sweeper.js';
import { settingsRoute } from '../src/host.js';

const epoch = new Date(2026, 11, 3, 10).getTime();
const config = (patch = {}) => ({ ...DEFAULT_CONFIG, ...patch });

function fixture() {
  const rows = new Map();
  const actions = [];
  let value = initialState();
  let timestamp = epoch;
  let version = 0;
  let sweeper;
  let failWrite = false;
  const runtime = {
    deleteAvailable: true,
    list: async () => [...rows.values()].map((row) => ({ ...row })),
    withArchived: async (cb) => cb({ token: `v${version}`, archivedIds: [...rows.values()].filter((row) => row.archived).map((row) => row.id) }),
    async archive(id, cutoff, stillEnabled) {
      const row = rows.get(id);
      if (!row || row.archived || row.protected || row.updatedAt > cutoff || !stillEnabled(row.updatedAt)) return null;
      actions.push(['archive', id]);
      await changeArchive(id, true);
      return { bytes: row.sizeBytes, at: timestamp };
    },
    async remove(id, stillEligible) {
      const row = rows.get(id);
      if (!row?.archived || row.protected || !stillEligible(id)) return null;
      rows.delete(id);
      version += 1;
      actions.push(['delete', id]);
      return { bytes: row.sizeBytes, at: timestamp };
    },
  };
  const global = {
    get: () => structuredClone(value),
    set: async (next) => {
      if (failWrite) { failWrite = false; throw new Error('test write failure'); }
      value = structuredClone(next);
    },
  };
  function boot() { sweeper = createSweeper(runtime, global, { now: () => timestamp }); return sweeper; }
  async function changeArchive(id, archived, notify = true) {
    const row = rows.get(id);
    row.archived = archived;
    version += 1;
    if (notify) await (archived ? sweeper.archived(id) : sweeper.unarchiving(id));
  }
  function add(id, attributes = {}) {
    rows.set(id, { id, updatedAt: epoch, archived: false, protected: false, deletable: true, sizeBytes: 16, ...attributes });
  }
  return { actions, add, boot, changeArchive, runtime, global, time: (value) => { timestamp = value; }, failNext: () => { failWrite = true; } };
}

async function enableDelete(sweeper, options = {}) {
  await sweeper.save({ baseConfig: config(), config: config({ deleteOn: true, ...options }), confirmed: true });
}

test('absolute archive deadline: one millisecond before, exactly at, and long overdue', async () => {
  const f = fixture();
  f.add('older', { updatedAt: epoch - 100 * DAY_MS, sizeBytes: 24 });
  f.add('threshold');
  f.add('protected', { updatedAt: epoch - 100 * DAY_MS, protected: true, sizeBytes: undefined });
  const sweeper = f.boot();
  const deadline = triggerAt(epoch, 30);
  f.time(deadline - 1);
  await sweeper.tick();
  assert.deepEqual(f.actions, [['archive', 'older']]);
  const first = await sweeper.snapshot();
  assert.equal(first.totalBytes, 40);
  assert.equal(first.unmeasured, 1);
  assert.equal(first.days.at(-1).archiveBytes, 24);
  f.time(deadline);
  await sweeper.tick();
  assert.deepEqual(f.actions, [['archive', 'older'], ['archive', 'threshold']]);
  assert.equal((await sweeper.snapshot()).days.at(-1).archiveBytes, 40);
});

test('file modification timestamps may have fractional milliseconds', async () => {
  const f = fixture();
  f.add('fractional', { updatedAt: epoch + 0.25 });
  const sweeper = f.boot();
  f.time(epoch + 30 * DAY_MS);
  await sweeper.tick();
  assert.deepEqual(f.actions, []);
  f.time(epoch + 30 * DAY_MS + 1);
  await sweeper.tick();
  assert.deepEqual(f.actions, [['archive', 'fractional']]);
});

test('manual archive starts its own clock and catches up after restart past the deadline', async () => {
  const f = fixture();
  f.add('manual', { updatedAt: epoch - 100 * DAY_MS });
  const sweeper = f.boot();
  await f.changeArchive('manual', true);
  await enableDelete(sweeper);
  f.time(epoch + 7 * DAY_MS - 1);
  await sweeper.tick();
  assert.deepEqual(f.actions, []);
  assert.equal(f.global.get().clocks.manual.source, 'event');
  await sweeper.close();
  const restarted = f.boot();
  f.time(epoch + 38 * DAY_MS);
  await restarted.tick();
  assert.deepEqual(f.actions, [['delete', 'manual']]);
  const snapshot = await restarted.snapshot();
  assert.equal(snapshot.totalBytes, 0);
  assert.equal(snapshot.days.at(-1).deleteBytes, 16);
  assert.equal(snapshot.days.reduce((sum, day) => sum + day.archiveBytes, 0), 0);
});

test('existing archives get an observed clock, reset offline on archive epoch change', async () => {
  const f = fixture();
  f.add('old', { archived: true, updatedAt: epoch - 90 * DAY_MS });
  const sweeper = f.boot();
  await enableDelete(sweeper);
  await sweeper.tick();
  assert.deepEqual(f.actions, []);
  assert.equal((await sweeper.snapshot()).legacyObserved, 1);
  await sweeper.close();
  await f.changeArchive('old', false, false);
  await f.changeArchive('old', true, false);
  const restarted = f.boot();
  f.time(epoch + 20 * DAY_MS);
  await restarted.tick();
  assert.deepEqual(f.actions, []);
  f.time(epoch + 27 * DAY_MS);
  await restarted.tick();
  assert.deepEqual(f.actions, [['delete', 'old']]);
});

test('unarchive and rearchive reset the previous clock, also when a clock write fails', async () => {
  const f = fixture();
  f.add('session');
  const sweeper = f.boot();
  await f.changeArchive('session', true);
  await enableDelete(sweeper);
  await sweeper.tick();
  f.time(epoch + 8 * DAY_MS);
  f.failNext();
  await assert.rejects(f.changeArchive('session', false));
  await f.changeArchive('session', true);
  await sweeper.tick();
  assert.deepEqual(f.actions, []);
  f.time(epoch + 15 * DAY_MS);
  await sweeper.tick();
  assert.deepEqual(f.actions, [['delete', 'session']]);
});

test('new settings enable deletion after seven days; saved opt-outs survive restart', async () => {
  const f = fixture();
  const sweeper = f.boot();
  assert.equal((await sweeper.snapshot()).config.deleteOn, true);
  assert.equal(DEFAULT_CONFIG.deleteDays, 7);
  await sweeper.save({ baseConfig: config(), config: config({ deleteOn: false }) });
  await sweeper.close();
  assert.equal((await f.boot().snapshot()).config.deleteOn, false);
});

test('HTTP settings require a current base and explicit confirmation for deletion changes', async () => {
  const f = fixture();
  const sweeper = f.boot();
  async function post(data, headers = { 'content-type': 'application/json' }) {
    const request = new Request('http://localhost/api/dsh-sweeper/settings', { method: 'POST', headers, body: JSON.stringify(data) });
    const response = await settingsRoute(sweeper, request);
    return [response.status, await response.json()];
  }
  const enabled = config({ deleteOn: true });
  const disabled = config({ deleteOn: false });
  assert.equal((await post({ baseConfig: enabled, config: disabled }))[0], 200);
  assert.deepEqual(await post({ baseConfig: disabled, config: enabled }), [400, { error: 'confirmation-required' }]);
  const good = await post({ baseConfig: disabled, config: enabled, confirmed: true });
  assert.equal(good[0], 200);
  assert.deepEqual(good[1].config, enabled);
  assert.deepEqual(await post({ baseConfig: disabled, config: enabled, confirmed: true }), [409, { error: 'conflict' }]);
  assert.deepEqual(await post({ baseConfig: enabled, config: config({ deleteOn: true, deleteDays: 2 }) }), [400, { error: 'confirmation-required' }]);
  assert.deepEqual(await post({ baseConfig: enabled, config: config({ deleteDays: 0 }) }), [400, { error: 'invalid-settings' }]);
  assert.deepEqual(await post({ baseConfig: enabled, config: config() }, { 'content-type': 'application/json', 'sec-fetch-site': 'cross-site' }), [400, { error: 'invalid-settings' }]);
  assert.equal((await post({ baseConfig: enabled, config: config() }))[0], 200);
});

test('settings load from lightweight metadata while the history scan is pending', async () => {
  const f = fixture();
  f.add('cold');
  const sweeper = f.boot();
  f.runtime.list = async () => { throw new Error('the settings route must not wait for history'); };
  f.runtime.summary = async () => ({
    items: [{ id: 'cold', sizeBytes: 16, archived: false, protected: true, deletable: false }],
    at: epoch, activityPending: true,
  });

  const response = await settingsRoute(sweeper, new Request('http://localhost/api/dsh-sweeper/settings'));
  assert.equal(response.status, 200);
  const snapshot = await response.json();
  assert.deepEqual(snapshot.config, config());
  assert.equal(snapshot.totalBytes, 16);
  assert.equal(snapshot.sessionCount, 1);
  assert.equal(snapshot.activityPending, true);
  assert.equal(snapshot.archiveEligible, null);
  assert.equal(snapshot.deleteEligible, null);
});
