import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { registerServiceWorker } from '../src/pwa.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('manifest has a unique origin-scoped ID, relative scope/start_url, and valid raster icons', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.webmanifest'), 'utf8'));
  assert.equal(manifest.id, '/screen-recorder/');
  assert.equal(new URL(manifest.id, 'https://dafioram.github.io/').href, 'https://dafioram.github.io/screen-recorder/');
  assert.equal(manifest.start_url, './');
  assert.equal(manifest.scope, './');
  assert.equal(manifest.display, 'standalone');

  for (const size of [192, 512]) {
    const icon = manifest.icons.find((i) => i.sizes === `${size}x${size}` && (i.purpose || 'any').split(' ').includes('any'));
    assert.ok(icon, `Missing ${size}px general-purpose icon`);
    const png = fs.readFileSync(path.join(root, icon.src));
    assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
    assert.equal(png.readUInt32BE(16), size);
    assert.equal(png.readUInt32BE(20), size);
  }
});

test('service worker precaches every app asset, isolates caches, and serves offline', async () => {
  const scope = 'https://dafioram.github.io/screen-recorder/';
  const store = new Map();
  const listeners = new Map();
  let skipWaitingCalled = false;
  let claimed = false;
  let online = true;
  const pending = [];

  class FakeResponse {
    constructor(body, { status = 200, type = 'basic', redirected = false } = {}) {
      this.body = body;
      this.status = status;
      this.ok = status >= 200 && status < 300;
      this.type = type;
      this.redirected = redirected;
    }
    clone() {
      return new FakeResponse(this.body, { status: this.status, type: this.type, redirected: this.redirected });
    }
  }
  class FakeRequest {
    constructor(url, opts = {}) {
      this.url = String(url);
      this.method = opts.method || 'GET';
      this.mode = opts.mode || 'cors';
      this.cache = opts.cache || 'default';
    }
  }

  const cacheObj = {
    async put(key, res) { store.set(typeof key === 'string' ? key : key.url, res); },
    async match(key) { return store.get(typeof key === 'string' ? key : key.url); },
  };
  const swSandbox = {
    URL,
    Request: FakeRequest,
    Response: FakeResponse,
    console,
    registration: { scope },
    skipWaiting: async () => { skipWaitingCalled = true; },
    clients: { claim: async () => { claimed = true; } },
    caches: {
      open: async () => cacheObj,
      keys: async () => [
        `screen-recorder:${scope}:v0`,
        `screen-recorder:${scope}:v1`,
        'mathlearn-v2',
        'simpletasklist-v1.1.1',
      ],
      deleted: [],
      delete: async (k) => { swSandbox.caches.deleted.push(k); return true; },
    },
    addEventListener: (type, fn) => listeners.set(type, fn),
    fetch: async (input) => {
      if (!online) throw new Error('offline');
      const url = new URL(typeof input === 'string' ? input : input.url);
      const rel = url.pathname.replace(/^\/screen-recorder\//, '');
      const full = path.join(root, rel);
      assert.ok(fs.existsSync(full), `precached file missing on disk: ${rel}`);
      return new FakeResponse(fs.readFileSync(full, 'utf8'));
    },
  };
  swSandbox.self = swSandbox;
  vm.createContext(swSandbox);
  vm.runInContext(fs.readFileSync(path.join(root, 'sw.js'), 'utf8'), swSandbox, { filename: 'sw.js' });

  let installPromise;
  listeners.get('install')({ waitUntil: (p) => { installPromise = p; } });
  await installPromise;
  assert.equal(skipWaitingCalled, true);

  const srcFiles = fs.readdirSync(path.join(root, 'src')).map((f) => `src/${f}`);
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.webmanifest'), 'utf8'));
  for (const required of ['index.html', 'styles.css', 'manifest.webmanifest', 'icons/apple-touch-icon.png', ...srcFiles, ...manifest.icons.map((i) => i.src)]) {
    assert.ok(store.has(new URL(required, scope).href), `not precached: ${required}`);
  }

  let activatePromise;
  listeners.get('activate')({ waitUntil: (p) => { activatePromise = p; } });
  await activatePromise;
  assert.equal(claimed, true);
  assert.deepEqual(swSandbox.caches.deleted, [`screen-recorder:${scope}:v0`]);

  online = false;
  async function swFetch(url, mode = 'navigate') {
    let responsePromise;
    listeners.get('fetch')({
      request: new FakeRequest(url, { mode }),
      respondWith: (p) => { responsePromise = p; },
      waitUntil: (p) => { pending.push(p); },
    });
    return responsePromise;
  }

  const rootRes = await swFetch('https://dafioram.github.io/screen-recorder/');
  assert.equal(rootRes.status, 200);
  assert.match(rootRes.body, /Screen Recorder/);

  const workerRes = await swFetch('https://dafioram.github.io/screen-recorder/src/storage.worker.js', 'same-origin');
  assert.equal(workerRes.status, 200);

  await Promise.all(pending);
});

test('registerServiceWorker skips file:// and registers with ./ scope on HTTPS', () => {
  const calls = [];
  const nav = {
    serviceWorker: {
      register: async (url, opts) => { calls.push({ url, opts }); },
    },
  };
  assert.equal(registerServiceWorker({ nav, loc: { protocol: 'file:' }, win: { document: { readyState: 'complete' } } }), false);
  assert.equal(calls.length, 0);

  assert.equal(registerServiceWorker({ nav, loc: { protocol: 'https:' }, win: { document: { readyState: 'complete' } } }), true);
  assert.deepEqual(calls, [{ url: './sw.js', opts: { scope: './', updateViaCache: 'none' } }]);
});
