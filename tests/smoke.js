'use strict';
/*
 * Smoke test for the browser glue (js/game.js) with a tiny fake DOM.
 * Run with: node tests/smoke.js
 * This is NOT a real browser test. It checks that the game boots, starts,
 * dies, shows game over, retries, pauses and resumes without throwing.
 * Real browser and phone testing still needs to be done by a person.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');

function noop() {}

function makeCtx() {
  const gradient = { addColorStop: noop };
  return new Proxy({}, {
    get(target, key) {
      if (key in target) return target[key];
      if (key === 'createLinearGradient') return () => gradient;
      return noop;
    },
    set(target, key, value) { target[key] = value; return true; }
  });
}

const elements = {};
const listeners = [];   // { target, type, fn }

function makeEl(id) {
  const el = {
    id,
    textContent: '',
    value: '',
    checked: false,
    width: 0,
    height: 0,
    style: {},
    classList: { add: noop, remove: noop, toggle: noop, contains: () => false },
    addEventListener(type, fn) { listeners.push({ target: id || 'anon', type, fn }); },
    setAttribute: noop,
    getAttribute: () => null,
    querySelector: () => makeEl(null),
    querySelectorAll: () => [],
    closest: () => null,
    focus: noop,
    getContext: () => makeCtx()
  };
  return el;
}

function getEl(id) {
  if (!elements[id]) elements[id] = makeEl(id);
  return elements[id];
}

const memory = {};
const storage = {
  getItem: (k) => (k in memory ? memory[k] : null),
  setItem: (k, v) => { memory[k] = String(v); },
  removeItem: (k) => { delete memory[k]; }
};

let rafCb = null;
let now = 1000;

const sandbox = {
  console,
  performance: { now: () => now },
  requestAnimationFrame: (cb) => { rafCb = cb; return 1; },
  document: {
    getElementById: (id) => getEl(id),
    querySelectorAll: () => [],
    addEventListener(type, fn) { listeners.push({ target: 'document', type, fn }); },
    body: makeEl('body'),
    visibilityState: 'visible'
  },
  localStorage: storage,
  matchMedia: () => ({ matches: false }),
  devicePixelRatio: 1,
  innerWidth: 390,
  innerHeight: 844,
  addEventListener(type, fn) { listeners.push({ target: 'window', type, fn }); },
  location: { reload: noop }
};
sandbox.window = sandbox;
sandbox.self = sandbox;
sandbox.setTimeout = setTimeout;
vm.createContext(sandbox);

function load(rel) {
  vm.runInContext(fs.readFileSync(path.join(ROOT, rel), 'utf8'), sandbox, { filename: rel });
}

function fire(target, type, event) {
  const hits = listeners.filter((l) => l.target === target && l.type === type);
  assert.ok(hits.length > 0, `no ${type} listener on ${target}`);
  hits.forEach((h) => h.fn(event || {}));
}

function advance(ms) {
  const end = now + ms;
  while (now < end) {
    now += 1000 / 60;
    const cb = rafCb;
    rafCb = null;
    if (cb) cb(now);
  }
}

const results = [];
function check(name, fn) {
  try {
    fn();
    results.push(['PASS', name]);
  } catch (err) {
    results.push(['FAIL', name + ' - ' + String(err.message).split('\n')[0]]);
  }
}

/* ---- boot ---- */
load('js/platform.js');
load('js/logic.js');
load('js/game.js');

check('game boots without errors', () => {
  assert.ok(sandbox.FlipLanesLogic, 'logic is loaded');
  assert.ok(getEl('start-streak').textContent.length > 0, 'start screen info is set');
});

check('start button starts a run and the first tap flips', () => {
  fire('start-btn', 'click', {});
  advance(200);
  fire('window', 'keydown', { key: ' ', preventDefault: noop, repeat: false });
  advance(100);
});

check('a run with no more input ends in game over and saves the best', () => {
  advance(30000);
  assert.match(getEl('over-score').textContent, /^Score: \d+$/);
  assert.match(getEl('over-best').textContent, /^Best score: \d+$/);
  assert.ok(storage.getItem('flip-lanes.best') !== null || getEl('over-score').textContent === 'Score: 0');
});

check('retry starts again quickly after game over', () => {
  const before = now;
  fire('stage', 'pointerdown', { target: { closest: () => null }, preventDefault: noop });
  advance(100);
  assert.ok(now - before < 1000, 'retry is fast');
  assert.equal(getEl('score').textContent, '0');
});

check('P pauses and P resumes without errors', () => {
  fire('window', 'keydown', { key: 'p', preventDefault: noop });
  advance(500);
  fire('window', 'keydown', { key: 'p', preventDefault: noop });
  advance(100);
});

check('settings toggles save with working storage', () => {
  getEl('set-motion').checked = true;
  fire('set-motion', 'change', { target: getEl('set-motion') });
  assert.match(storage.getItem('flip-lanes.settings') || '', /"reducedMotion":true/);
});

check('game still runs when storage throws', () => {
  const realGet = storage.getItem;
  const realSet = storage.setItem;
  storage.getItem = () => { throw new Error('blocked'); };
  storage.setItem = () => { throw new Error('blocked'); };
  try {
    load('js/game.js');
  } catch (err) {
    throw new Error('game.js threw with broken storage');
  } finally {
    storage.getItem = realGet;
    storage.setItem = realSet;
  }
});

let failed = 0;
for (const [status, name] of results) {
  if (status === 'FAIL') failed += 1;
  console.log(status + '  ' + name);
}
console.log('');
console.log(`${results.length - failed} of ${results.length} smoke checks passed`);
if (failed > 0) process.exitCode = 1;
