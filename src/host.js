import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { initialState, parseState } from './policy.js';
import { createRuntime } from './runtime.js';
import { createSweeper, SettingsError } from './sweeper.js';

export const name = 'dsh-sweeper';
export const inject = ['connection', 'storageDomain', 'workspaceRegistry', 'sessionPersistence', 'sessions'];
const settingsPath = '/api/dsh-sweeper/settings';
const heartbeatMs = 60_000;

function protectLpipe(id) {
  const path = join(process.env.DSH_HOME || join(homedir(), '.dsh'), 'life-pipline', 'config.json');
  try {
    const config = JSON.parse(readFileSync(path, 'utf8'));
    if (!config || typeof config !== 'object' || Array.isArray(config)) return true;
    const mainId = config.mainSessionId;
    return mainId == null ? false : typeof mainId !== 'string' || mainId.trim() === id;
  } catch (error) {
    return error?.code !== 'ENOENT';
  }
}

const json = (data, status = 200) => Response.json(data, { status, headers: { 'cache-control': 'no-store' } });

async function readPayload(request) {
  if (request.method !== 'POST' || request.headers.get('sec-fetch-site') === 'cross-site' ||
      request.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase() !== 'application/json') return null;
  try {
    const text = await request.text();
    return text.length <= 4096 ? JSON.parse(text) : null;
  } catch { return null; }
}

export async function deletionRoute(remove, request) {
  const body = await readPayload(request);
  if (body?.confirmed !== true) return json({ error: 'invalid' }, 400);
  const result = await remove(body.sessionId);
  return json(result, result.error ? 409 : 200);
}

export function settingsRoute(sweeper, request, warn = () => {}) {
  return (async () => {
    try {
      if (request.method === 'POST') {
        const body = await readPayload(request);
        if (!body) return json({ error: 'invalid-settings' }, 400);
        await sweeper.save(body);
      }
      const retryActivity = request.method === 'GET' && new URL(request.url).searchParams.get('retryActivity') === '1';
      return json(await sweeper.snapshot({ retryActivity }));
    } catch (error) {
      if (error instanceof SettingsError) return json({ error: error.code }, error.status);
      warn('Sweeper settings request failed', error);
      return json({ error: 'unavailable' }, 503);
    }
  })();
}

export async function apply(ctx) {
  const domain = await ctx.storageDomain.open({
    name: 'dsh_sweeper', version: 1, tables: {},
    global: { schema: { parse: parseState }, initial: initialState() },
  });
  const warn = (message, error) => ctx.logger.warn('%s: %s', message, error);
  let sweeper;
  try {
    const runtime = createRuntime(ctx, { protectedSession: protectLpipe });
    sweeper = createSweeper(runtime, domain.global, { warn });
    ctx.on('workspace/session-archived', ({ sessionId }) => {
      // Queue our write synchronously at admission, without delaying native archival.
      void sweeper.archived(sessionId).catch((error) => warn('Sweeper archive timestamp write failed', error));
    });
    ctx.on('workspace/session-unarchiving', ({ sessionId }) => {
      void sweeper.unarchiving(sessionId).catch((error) => warn('Sweeper archive timestamp reset failed', error));
    });
    ctx.on('api-session/removed', () => sweeper.invalidate());
    ctx.on('workspace/session-deleted', () => sweeper.invalidate());
    ctx.effect(() => ctx.connection.fetch.register({
      path: '/api/dsh-sweeper/delete', methods: ['POST'], requestBody: 'buffered',
      fetch: (request) => deletionRoute(runtime.removeNow, request),
    }));
    ctx.effect(() => ctx.connection.fetch.register({
      path: settingsPath, methods: ['GET', 'POST'], requestBody: 'buffered',
      fetch: (request) => settingsRoute(sweeper, request, warn),
    }));
    ctx.effect(() => {
      const heartbeat = () => { void sweeper.tick().catch((error) => warn('Sweeper heartbeat failed', error)); };
      const initial = setTimeout(heartbeat, 0);
      const interval = setInterval(heartbeat, heartbeatMs);
      interval.unref?.();
      return async () => {
        clearTimeout(initial);
        clearInterval(interval);
        try { await sweeper.close(); }
        finally { await domain.close(); }
      };
    });
  } catch (error) {
    try { await sweeper?.close(); }
    finally { await domain.close(); }
    throw error;
  }
}
