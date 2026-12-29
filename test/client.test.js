import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { deletionRoute, settingsRoute } from '../src/host.js';
import { createRuntime } from '../src/runtime.js';
import { initialState } from '../src/policy.js';
import { createSweeper } from '../src/sweeper.js';

// Run the registered Settings component without mounting its child views or a browser.
function settingsPage(fetch) {
  const hooks = [];
  let cursor, elements = [], page, timer;
  const react = {
    createElement(type, props, ...children) {
      const element = { type, props, children };
      elements.push(element);
      return element;
    },
    useId: () => 'heading',
    useRef: (current) => hooks[cursor++] ??= { current },
    useState(initial) {
      const i = cursor++;
      if (!(i in hooks)) hooks[i] = initial;
      return [hooks[i], (next) => { hooks[i] = typeof next === 'function' ? next(hooks[i]) : next; }];
    },
    useEffect(start, deps) {
      const i = cursor++;
      if (hooks[i] && deps.every((value, j) => Object.is(value, hooks[i].deps[j]))) return;
      hooks[i]?.stop?.();
      hooks[i] = { deps, stop: start() };
    },
  };
  const ctx = {
    effect() {},
    slots: { inject: (_, install) => install(), register: ({ name }, view) => { if (name === 'plugins.bundle.config') page = view; } },
  };
  runInNewContext(readFileSync(new URL('../src/client.js', import.meta.url), 'utf8'), {
    window: { __ModuleLoader__: { load: ({ factory }) => factory(() => react).apply(ctx) } },
    document: { documentElement: { lang: 'en' } }, fetch, AbortController,
    setTimeout: (fn) => (timer = fn), clearTimeout: (fn) => { if (fn === timer) timer = null; },
  });
  return {
    render() {
      elements = [];
      cursor = 0;
      const settings = page({ view: 'page', t: (key) => key });
      settings.type(settings.props);
      return elements;
    },
    poll() {
      assert.ok(timer, 'pending activity must have a scheduled poll');
      const run = timer;
      timer = null;
      return run();
    },
  };
}

test('native session deletion follows Archive without a second divider or legacy row', () => {
  let menu, messages;
  const slots = [];
  const ctx = {
    effect: start => start(),
    get: key => key === 'contextMenus' && { register: contribution => { menu = contribution; } },
    locale: { register: (_, dict) => { messages = dict.zh; }, bind: () => key => messages[key] },
    slots: { inject: (_, install) => install(), register: ({ name }) => slots.push(name) },
  };
  runInNewContext(readFileSync(new URL('../src/client.js', import.meta.url), 'utf8'), {
    window: { __ModuleLoader__: { load: ({ factory }) => factory(() => ({ createElement() {} })).apply(ctx) } },
  });
  assert.equal(menu.target, 'session');
  assert.equal(menu.order, 601);
  const [action] = menu.resolve({ sessionId: 'selected' });
  assert.equal(action.label, '删除会话');
  assert.equal(action.afterContent, true);
  assert.ok(!action.separatorBefore);
  assert.equal(action.danger, true);
  assert.ok(!slots.includes('sidebar.workspaces.session.menu.item'));
});

test('manual deletion requires confirmation and preserves exact IDs and main conversation protection', async () => {
  const calls = [];
  const services = {
    sessionPersistence: { capabilities: () => ({ delete: true }) },
    workspaceRegistry: { async deleteSession(id) {
      calls.push(id);
      if (id === 'gone') throw Object.assign(new Error(), { name: 'WorkspaceUnknownSessionError' });
      return [id, 'side'];
    } },
  };
  const runtime = createRuntime({ get: key => services[key], on() {} }, { protectedSession: id => id === 'main' });
  const request = (sessionId, confirmed = true, site = 'same-origin') => deletionRoute(runtime.removeNow,
    new Request('http://localhost/api/dsh-sweeper/delete', { method: 'POST',
      headers: { 'content-type': 'application/json', 'sec-fetch-site': site }, body: JSON.stringify({ sessionId, confirmed }) }));
  assert.equal((await request('id', false)).status, 400);
  assert.equal((await request('id', true, 'cross-site')).status, 400);
  for (const id of ['main', ' id', '../id', '', null]) assert.equal((await request(id)).ok, false);
  assert.deepEqual(calls, []);
  assert.deepEqual(await (await request('aa_42-sess')).json(), { sessionId: 'aa_42-sess', count: 2 });
  assert.deepEqual(await (await request('gone')).json(), { error: 'missing' });
  assert.deepEqual(calls, ['aa_42-sess', 'gone']);
  await runtime.close();
});

test('manual retry marks just one GET and a failed save restarts an interrupted poll', async () => {
  const snapshot = await createSweeper({ list: async () => [], deleteAvailable: false }, { get: initialState }).snapshot();
  const calls = [];
  const ui = settingsPage(async (url, { method = 'GET', signal }) => {
    calls.push([method, new URL(url, 'http://localhost/').search]);
    if (method === 'POST') return Response.json({ error: 'invalid-settings' }, { status: 400 });
    if (calls.length === 3) return new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason)));
    return Response.json({ ...snapshot, activityPending: calls.length < 4, activityError: calls.length === 1 });
  });

  ui.render();
  await new Promise(resolve => setImmediate(resolve));
  ui.render().find(el => el.children[0] === 'retryActivity').props.onClick();
  assert.ok(ui.render().some(el => el.children[0] === 'activityRetrying'));
  await ui.poll();
  assert.deepEqual(calls[1], ['GET', '?retryActivity=1']);
  ui.render().find(el => el.props?.rule === 'archive').props.update('archiveDays', '31');
  const blocked = ui.poll();
  assert.deepEqual(calls[2], ['GET', '']);
  ui.render().find(el => el.type === 'form').props.onSubmit({ preventDefault() {} });
  await blocked;
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(calls[3], ['POST', '']);
  ui.render();
  await ui.poll();
  assert.deepEqual(calls[4], ['GET', '']);
  assert.ok(ui.render().some(el => el.children[0] === 'activityComplete'));
});

test('activity polling preserves the settings base and surfaces concurrent edits', async () => {
  let state = initialState();
  const global = {
    get: () => structuredClone(state),
    set: async (next) => { state = structuredClone(next); },
  };
  const runtime = {
    deleteAvailable: false,
    summary: async () => ({ items: [], at: Date.now(), activityPending: true, activityError: false }),
  };
  const sweeper = createSweeper(runtime, global);
  const calls = [];
  const ui = settingsPage(async (url, options = {}) => {
    const method = options.method ?? 'GET';
    const response = await settingsRoute(sweeper, new Request(new URL(url, 'http://localhost/'), options));
    calls.push({ method, status: response.status });
    return response;
  });

  ui.render();
  await new Promise(resolve => setImmediate(resolve));
  ui.render().find(el => el.props?.rule === 'archive').props.update('archiveDays', '31');
  ui.render();
  await sweeper.save({ baseConfig: state.config, config: { ...state.config, archiveOn: false } });
  await ui.poll();

  const updated = ui.render();
  assert.ok(updated.some(el => el.props?.role === 'status' && el.children[0] === 'conflict'));
  updated.find(el => el.type === 'form').props.onSubmit({ preventDefault() {} });
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(calls, [{ method: 'GET', status: 200 }, { method: 'GET', status: 200 }]);
  assert.equal(state.config.archiveOn, false);
  assert.equal(state.config.archiveDays, 30);
  await sweeper.close();
});

test('clean settings follow an external config update during activity polling', async () => {
  let state = initialState();
  const global = {
    get: () => structuredClone(state),
    set: async (next) => { state = structuredClone(next); },
  };
  const sweeper = createSweeper({
    deleteAvailable: false,
    summary: async () => ({ items: [], at: Date.now(), activityPending: true, activityError: false }),
  }, global);
  const ui = settingsPage(async (url, options = {}) => settingsRoute(
    sweeper, new Request(new URL(url, 'http://localhost/'), options),
  ));

  ui.render();
  await new Promise(resolve => setImmediate(resolve));
  ui.render();
  await sweeper.save({ baseConfig: state.config, config: { ...state.config, archiveOn: false } });
  await ui.poll();

  const updated = ui.render();
  assert.equal(updated.find(el => el.props?.rule === 'archive').props.draft.archiveOn, false);
  assert.ok(updated.some(el => el.props?.role === 'status' && el.children[0] === 'ready'));
  await sweeper.close();
});

test('background polling confirms a save after its reply and immediate readback are lost', async () => {
  let state = initialState();
  const global = {
    get: () => structuredClone(state),
    set: async (next) => { state = structuredClone(next); },
  };
  const sweeper = createSweeper({
    deleteAvailable: false,
    summary: async () => ({ items: [], at: Date.now(), activityPending: true, activityError: false }),
  }, global);
  const calls = [];
  const ui = settingsPage(async (url, options = {}) => {
    const method = options.method ?? 'GET';
    calls.push(method);
    if (method === 'POST') {
      await settingsRoute(sweeper, new Request(new URL(url, 'http://localhost/'), options));
      throw new TypeError('simulated lost save reply');
    }
    if (calls.length === 3) throw new TypeError('simulated failed immediate readback');
    return settingsRoute(sweeper, new Request(new URL(url, 'http://localhost/'), options));
  });

  ui.render();
  await new Promise(resolve => setImmediate(resolve));
  ui.render().find(el => el.props?.rule === 'archive').props.update('archiveDays', '31');
  ui.render().find(el => el.type === 'form').props.onSubmit({ preventDefault() {} });
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(calls, ['GET', 'POST', 'GET']);
  assert.equal(state.config.archiveDays, 31);

  ui.render();
  await ui.poll();
  const updated = ui.render();
  assert.deepEqual(calls, ['GET', 'POST', 'GET', 'GET']);
  assert.ok(updated.some(el => el.props?.role === 'status' && el.children[0] === 'saved'));
  assert.equal(updated.find(el => el.props?.rule === 'archive').props.draft.archiveDays, '31');
  await sweeper.close();
});
