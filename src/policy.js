export const DAY_MS = 86_400_000;
export const DEFAULT_CONFIG = Object.freeze({ archiveOn: true, archiveDays: 30, deleteOn: false, deleteDays: 7 });

const configKeys = Object.keys(DEFAULT_CONFIG);
const daysValid = (n) => Number.isSafeInteger(n) && n >= 1 && n <= 3650;
const object = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const instant = (value) => Number.isFinite(value) && value >= 0 && value <= 8_640_000_000_000_000;
const time = (value) => Number.isSafeInteger(value) && instant(value);
export const measured = (bytes) => Number.isSafeInteger(bytes) && bytes >= 0;

export function parseConfig(value) {
  if (!object(value) || Object.keys(value).length !== configKeys.length || !configKeys.every((key) => Object.hasOwn(value, key)) ||
    typeof value.archiveOn !== 'boolean' || typeof value.deleteOn !== 'boolean' ||
    !daysValid(value.archiveDays) || !daysValid(value.deleteDays)) {
    throw new TypeError('Invalid Sweeper configuration');
  }
  return Object.fromEntries(configKeys.map((key) => [key, value[key]]));
}

export function sameConfig(before, after) {
  return configKeys.every((key) => before[key] === after[key]);
}

export function needsConfirmation(before, after) {
  return after.deleteOn && (!before.deleteOn || after.deleteDays < before.deleteDays);
}

export function initialState() {
  return { config: { ...DEFAULT_CONFIG }, clocks: {}, checkpoint: null, buckets: {}, lastRunAt: null };
}

// StorageDomain calls schema.parse for both writes and stored values.
export function parseState(value) {
  if (!object(value) || !object(value.clocks) || !object(value.buckets) ||
      !(value.checkpoint === null || typeof value.checkpoint === 'string') ||
      !(value.lastRunAt === null || time(value.lastRunAt))) throw new TypeError('Invalid Sweeper state');
  const clocks = Object.fromEntries(Object.entries(value.clocks).map(([id, row]) => {
    if (!object(row) || !time(row.at) || !['event', 'observed'].includes(row.source)) throw new TypeError('Invalid archive clock');
    return [id, { at: row.at, source: row.source }];
  }));
  const buckets = Object.fromEntries(Object.entries(value.buckets).map(([day, row]) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !object(row) || !measured(row.archiveBytes) || !measured(row.deleteBytes)) {
      throw new TypeError('Invalid statistics bucket');
    }
    return [day, { archiveBytes: row.archiveBytes, deleteBytes: row.deleteBytes }];
  }));
  return { config: parseConfig(value.config), clocks, checkpoint: value.checkpoint, buckets, lastRunAt: value.lastRunAt };
}

export const triggerAt = (start, days) => instant(start) ? start + days * DAY_MS : Infinity;

export const archiveReady = (row, config, now) => !row.archived && !row.protected &&
  now >= triggerAt(row.updatedAt, config.archiveDays);

export const deleteReady = (clock, config, now) => now >= triggerAt(clock?.at, config.deleteDays);

export function clockFor(state, id) {
  return Object.hasOwn(state.clocks, id) ? state.clocks[id] : undefined;
}

export function dayKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function recentDates(now, count) {
  const date = new Date(now);
  date.setHours(12, 0, 0, 0);
  date.setDate(date.getDate() - count + 1);
  return Array.from({ length: count }, () => {
    const key = dayKey(date);
    date.setDate(date.getDate() + 1);
    return key;
  });
}

export function chartDays(buckets, now) {
  return recentDates(now, 7).map((date) => ({ date, archiveBytes: 0, deleteBytes: 0, ...buckets[date] }));
}

export const addBytes = (a, b) => Math.min(Number.MAX_SAFE_INTEGER, a + b);

export function recordBytes(state, metric, at, bytes) {
  if (!measured(bytes)) return;
  const date = dayKey(new Date(at));
  const row = state.buckets[date] ?? { archiveBytes: 0, deleteBytes: 0 };
  state.buckets[date] = { ...row, [metric]: addBytes(row[metric], bytes) };
}

export function pruneBuckets(buckets, now) {
  const earliest = recentDates(now, 14)[0];
  for (const date of Object.keys(buckets)) {
    if (date < earliest) delete buckets[date];
  }
}
