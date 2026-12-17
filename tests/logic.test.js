'use strict';
/*
 * Logic tests for Flip Lanes. Run with: node tests/logic.test.js
 * No browser needed. Covers collision, scoring, difficulty ramp,
 * save/load with failing storage, restart reset, layout and streaks.
 */
const assert = require('node:assert/strict');
const path = require('node:path');
const L = require(path.join(__dirname, '..', 'js', 'logic.js'));
const C = L.CONFIG;

const tests = [];
function test(name, fn) {
  tests.push({ name, fn });
}

/* Deterministic random numbers (mulberry32). */
function rngFrom(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* Storage that throws on every call, like a locked-down browser. */
function failingStorage() {
  return {
    getItem() { throw new Error('blocked'); },
    setItem() { throw new Error('blocked'); },
    removeItem() { throw new Error('blocked'); }
  };
}

/* In-memory storage that works. */
function memoryStorage() {
  const data = {};
  return {
    getItem(k) { return Object.prototype.hasOwnProperty.call(data, k) ? data[k] : null; },
    setItem(k, v) { data[k] = String(v); },
    removeItem(k) { delete data[k]; }
  };
}

/* Bot: flips only when the current lane has a hazard in its reaction window
 * and the other lane does not. Used to check the generator is fair. */
function botFlip(s) {
  const px = L.playerX(s);
  const band = s.speed * C.DANGER_SEC;
  const danger = (lane) => s.hazards.some((h) =>
    h.lane === lane && h.x > px - C.SIZE && h.x - (px + C.SIZE) < band);
  if (danger(s.lane) && !danger(1 - s.lane)) {
    L.flip(s);
  }
}

/* Run a bot for a number of seconds. Returns the state and arrival times. */
function runBot(seed, seconds) {
  const rng = rngFrom(seed);
  const s = L.createState(960);
  const px = L.playerX(s);
  const arrivals = [];
  const seen = new Set();
  const dt = C.FIXED_STEP;
  const steps = Math.round(seconds / dt);
  for (let i = 0; i < steps && s.status === 'playing'; i += 1) {
    botFlip(s);
    L.step(s, dt, rng);
    for (const h of s.hazards) {
      if (!seen.has(h.id) && h.x <= px + C.SIZE) {
        seen.add(h.id);
        arrivals.push(s.t);
      }
    }
  }
  return { s, arrivals };
}

/* ---------- tests ---------- */

test('layout fits a 360px wide phone in portrait and landscape', () => {
  const p = L.layoutFor(360, 640);
  assert.ok(p.cssW <= 360 && p.cssH <= 640, 'portrait 360x640 must fit');
  const l = L.layoutFor(640, 360);
  assert.ok(l.cssW <= 640 && l.cssH <= 360, 'landscape 640x360 must fit');
  assert.ok(p.W >= 300, 'portrait world is not too narrow');
});

test('16:9 screen gives a 960 by 540 world', () => {
  const lay = L.layoutFor(1280, 720);
  assert.equal(lay.W, 960);
  assert.equal(lay.H, 540);
  assert.equal(lay.cssW, 1280);
  assert.equal(lay.cssH, 720);
});

test('world width is clamped for extreme shapes', () => {
  assert.equal(L.worldWidthFor(100, 1000), Math.round(C.WORLD_H * C.MIN_ASPECT));
  assert.equal(L.worldWidthFor(5000, 300), Math.round(C.WORLD_H * C.MAX_ASPECT));
});

test('flip switches lane and counts flips', () => {
  const s = L.createState(960);
  assert.equal(s.lane, 0);
  assert.equal(L.flip(s), true);
  assert.equal(s.lane, 1);
  assert.equal(s.flips, 1);
  L.flip(s);
  assert.equal(s.lane, 0);
});

test('flip does nothing after death', () => {
  const s = L.createState(960);
  s.status = 'dead';
  assert.equal(L.flip(s), false);
  assert.equal(s.lane, 0);
});

test('collision only happens in the same lane', () => {
  const s = L.createState(960);
  const px = L.playerX(s);
  s.hazards.push({ id: 1, lane: 1, x: px, passed: false });
  const events = L.step(s, 0.0001, () => 0.5);
  assert.deepEqual(events, [], 'other lane must not kill or score yet');
  assert.equal(s.status, 'playing', 'other lane must not kill');

  const t = L.createState(960);
  t.hazards.push({ id: 2, lane: 0, x: L.playerX(t), passed: false });
  L.step(t, 0.0001, () => 0.5);
  assert.equal(t.status, 'dead', 'same lane must kill');
  assert.equal(t.deathBy, 2);
});

test('a dodged hazard scores once', () => {
  const s = L.createState(960);
  const px = L.playerX(s);
  s.hazards.push({ id: 1, lane: 1, x: px - C.SIZE - 5, passed: false });
  let passes = 0;
  for (let i = 0; i < 120; i += 1) {
    passes += L.step(s, C.FIXED_STEP, () => 0.5).filter((e) => e === 'pass').length;
  }
  assert.equal(passes, 1);
  assert.equal(s.passed, 1);
});

test('speed ramps in tiers and stops at the cap', () => {
  assert.equal(L.speedFor(0), C.BASE_SPEED);
  assert.equal(L.speedFor(C.SPEED_TIER_EVERY - 1), C.BASE_SPEED);
  assert.ok(L.speedFor(C.SPEED_TIER_EVERY) > C.BASE_SPEED);
  assert.equal(L.speedFor(100000), C.MAX_SPEED);
  let prev = 0;
  for (let n = 0; n < 400; n += 1) {
    const v = L.speedFor(n);
    assert.ok(v >= prev, 'speed never goes down');
    prev = v;
  }
});

test('gaps shrink with tiers but never below the floor', () => {
  const r = () => 0;
  assert.ok(L.gapSecFor(0, r) >= C.GAP_MIN_SEC - 1e-9);
  assert.ok(L.gapSecFor(500, r) >= C.GAP_FLOOR_SEC - 1e-9);
  assert.ok(L.gapSecFor(500, r) <= L.gapSecFor(0, r));
});

test('a player who never flips dies early', () => {
  const rng = rngFrom(7);
  const s = L.createState(960);
  let t = 0;
  while (s.status === 'playing' && t < 30) {
    L.step(s, C.FIXED_STEP, rng);
    t += C.FIXED_STEP;
  }
  // Lane 0 is blocked often enough that a frozen player cannot last long.
  // This may take a few seconds, but it must end.
  assert.equal(s.status, 'dead');
});

test('bot survives 90 seconds on 30 seeds (generator is fair)', () => {
  for (let seed = 1; seed <= 30; seed += 1) {
    const { s } = runBot(seed * 97, 90);
    assert.equal(s.status, 'playing', `bot died on seed ${seed * 97} after ${s.passed} dodges`);
    assert.ok(s.passed >= 60, `bot should dodge many hazards, got ${s.passed}`);
  }
});

test('consecutive hazards arrive at least 0.5 s apart (always dodgeable)', () => {
  for (let seed = 1; seed <= 10; seed += 1) {
    const { arrivals } = runBot(seed * 31, 90);
    for (let i = 1; i < arrivals.length; i += 1) {
      const gap = arrivals[i] - arrivals[i - 1];
      assert.ok(gap >= 0.5, `gap ${gap.toFixed(3)} too short on seed ${seed}`);
    }
  }
});

test('first hazard waits for the quiet start', () => {
  const s = L.createState(960);
  const rng = rngFrom(3);
  let t = 0;
  while (s.hazards.length === 0 && t < 5) {
    L.step(s, C.FIXED_STEP, rng);
    t += C.FIXED_STEP;
  }
  assert.ok(t >= C.FIRST_GAP_SEC - C.FIXED_STEP, 'first hazard should not come at once');
});

test('save and load work with working storage', () => {
  const st = memoryStorage();
  assert.equal(L.loadBest(st), 0);
  assert.equal(L.saveBest(st, 12), 12);
  assert.equal(L.loadBest(st), 12);
  assert.equal(L.saveBest(st, 5), 12, 'a lower score never overwrites the best');
});

test('failing storage never throws and falls back to zero', () => {
  const st = failingStorage();
  assert.equal(L.loadBest(st), 0);
  assert.equal(L.saveBest(st, 99), 99, 'session best still shows when the save fails');
  assert.equal(L.loadBest(st), 0, 'nothing was stored');
  assert.equal(L.writeJSON(st, 'k', 1), false);
  assert.equal(L.readJSON(st, 'k', 'fallback'), 'fallback');
  assert.equal(L.loadBest(null), 0);
  assert.equal(L.saveBest(null, 4), 4, 'no storage at all still returns the session best');
});

test('corrupt stored values fall back safely', () => {
  const st = memoryStorage();
  st.setItem(C.BEST_KEY, '{not json');
  assert.equal(L.loadBest(st), 0);
  st.setItem(C.BEST_KEY, '"-5"');
  assert.equal(L.loadBest(st), 0);
  st.setItem(C.BEST_KEY, '7.9');
  assert.equal(L.loadBest(st), 7);
});

test('restart gives a clean state', () => {
  const s = L.createState(960);
  s.passed = 40;
  s.lane = 1;
  s.status = 'dead';
  s.hazards.push({ id: 9, lane: 0, x: 10, passed: false });
  const fresh = L.createState(960);
  assert.equal(fresh.status, 'playing');
  assert.equal(fresh.passed, 0);
  assert.equal(fresh.lane, 0);
  assert.equal(fresh.hazards.length, 0);
  assert.equal(fresh.spawnIn, C.FIRST_GAP_SEC);
  assert.equal(fresh.deathBy, null);
});

test('daily streak counts consecutive days and resets after a gap', () => {
  let r = L.nextStreak({ last: '', count: 0 }, '2026-12-30');
  assert.equal(r.count, 1);
  r = L.nextStreak(r, '2026-12-31');
  assert.equal(r.count, 2, 'streak continues across the year-end boundary');
  r = L.nextStreak(r, '2027-01-01');
  assert.equal(r.count, 3, 'streak continues into the new year');
  r = L.nextStreak(r, '2027-01-01');
  assert.equal(r.count, 3, 'same day does not add twice');
  r = L.nextStreak(r, '2027-01-05');
  assert.equal(r.count, 1, 'a missed day resets the streak');
});

test('active streak is zero when the last play is older than yesterday', () => {
  const rec = { last: '2026-12-15', count: 4 };
  assert.equal(L.activeStreak(rec, '2026-12-17'), 0, 'two days ago is a broken streak');
  assert.equal(L.activeStreak(rec, '2026-12-16'), 4, 'yesterday keeps the streak alive');
  assert.equal(L.activeStreak({ last: '2026-12-17', count: 4 }, '2026-12-17'), 4);
});

test('settings default from the reduced-motion preference', () => {
  const s = L.normalizeSettings(null, true);
  assert.deepEqual(s, { sound: true, reducedMotion: true, highContrast: false, shake: true, fx: true, ghost: true });
  const t = L.normalizeSettings({ sound: false, highContrast: true }, false);
  assert.equal(t.sound, false);
  assert.equal(t.highContrast, true);
  assert.equal(t.reducedMotion, false);
});

test('tap buffer: a tap just before the other lane clears is kept, an early one is dropped', () => {
  const make = () => {
    const s = L.createState(960);
    // Hazard in lane 1 overlaps the player, so a flip into lane 1 is blocked.
    s.hazards.push({ id: 1, lane: 1, x: L.playerX(s) + C.SIZE - 1, passed: false });
    return s;
  };
  const blocked = (s, lane) => s.hazards.some((h) => h.lane === lane && Math.abs(h.x - L.playerX(s)) < C.SIZE);
  // Find the step at which lane 1 becomes clear.
  const probe = make();
  let clearStep = -1;
  for (let k = 0; k < 300; k += 1) {
    if (!blocked(probe, 1)) { clearStep = k; break; }
    L.step(probe, C.FIXED_STEP, () => 0.5);
  }
  assert.ok(clearStep > 0, 'lane 1 should be blocked at first');
  // Tap m steps before the clear step (m = 0 means exactly at the clear step).
  const run = (m) => {
    const s = make();
    for (let k = 0; k <= clearStep + 2; k += 1) {
      if (k === clearStep - m) {
        L.tap(s);
      }
      L.step(s, C.FIXED_STEP, () => 0.5);
    }
    return { flips: s.flips, status: s.status };
  };
  assert.equal(run(0).flips, 1, 'a tap into a clear lane flips at once');
  assert.equal(run(2).flips, 1, 'a tap 2 steps early is kept');
  assert.equal(run(5).flips, 1, 'a tap 5 steps (83 ms) early is kept');
  assert.equal(run(12).flips, 0, 'a tap 12 steps (200 ms) early is dropped');
  assert.equal(run(12).status, 'playing', 'a dropped tap does not kill the player');
});

test('tap buffer keeps at most one flip and clears on a new run', () => {
  const s = L.createState(960);
  s.hazards.push({ id: 1, lane: 1, x: L.playerX(s), passed: false });
  assert.equal(L.tap(s), 'queued');
  assert.equal(L.tap(s), 'queued', 'a second tap does not stack a second flip');
  assert.equal(s.flips, 0);
  const fresh = L.createState(960);
  assert.equal(fresh.pending, 0, 'a new run starts with nothing queued');
});

test('near miss: a flip that leaves a hazard within 12 px adds one bonus, once', () => {
  const close = L.createState(960);
  close.hazards.push({ id: 1, lane: 0, x: L.playerX(close) + C.SIZE + 5, passed: false });
  assert.equal(L.flip(close), true);
  assert.equal(close.nearMisses, 1, 'gap of 5 px is a near miss');
  assert.equal(L.scoreOf(close), 1, 'the bonus is in the score');
  assert.equal(close.passed, 0, 'a near miss is not a dodge, so speed does not change');
  L.flip(close);
  assert.equal(close.nearMisses, 1, 'flipping back near the same hazard does not count again');

  const far = L.createState(960);
  far.hazards.push({ id: 2, lane: 0, x: L.playerX(far) + C.SIZE + 30, passed: false });
  L.flip(far);
  assert.equal(far.nearMisses, 0, 'a gap of 30 px is not a near miss');
  assert.equal(L.scoreOf(far), 0);
});

test('near miss count equals the number of close flips on fixed positions', () => {
  // Three hazards in lane 0 with fixed gaps: 4 px, 20 px and 9 px. Flip only at the close ones.
  const s = L.createState(960);
  const px = L.playerX(s);
  s.hazards.push({ id: 1, lane: 0, x: px + C.SIZE + 4, passed: false });
  s.hazards.push({ id: 2, lane: 0, x: px + C.SIZE + 20, passed: false });
  s.hazards.push({ id: 3, lane: 0, x: px + C.SIZE + 9, passed: false });
  L.flip(s);
  assert.equal(s.nearMisses, 2, 'the 4 px and 9 px hazards are both close');
  L.flip(s);
  L.flip(s);
  assert.equal(s.nearMisses, 2, 'the 20 px one was never close, so no extra bonus');
});

/* Runs the bot on a seeded daily rng and records every hazard it sees. */
function dailyFingerprint(dayKey, seconds) {
  const rng = L.seedRng(L.dailySeed(dayKey));
  const s = L.createState(960);
  const seen = [];
  const steps = Math.round(seconds / C.FIXED_STEP);
  for (let i = 0; i < steps && s.status === 'playing'; i += 1) {
    botFlip(s);
    L.step(s, C.FIXED_STEP, rng);
    for (const h of s.hazards) {
      if (!seen.some((x) => x.id === h.id)) {
        seen.push({ id: h.id, lane: h.lane, x: Math.round(h.x) });
      }
    }
  }
  return seen.slice(0, 200);
}

test('seeded rng matches the reference generator and stays in [0, 1)', () => {
  const a = L.seedRng(12345);
  const b = rngFrom(12345);
  for (let i = 0; i < 1000; i += 1) {
    const v = a();
    assert.equal(v, b(), `value ${i} differs`);
    assert.ok(v >= 0 && v < 1, `value ${v} out of range`);
  }
});

test('same date gives the same first 200 hazards', () => {
  const one = dailyFingerprint('2026-12-17', 120);
  const two = dailyFingerprint('2026-12-17', 120);
  assert.ok(one.length >= 50, `expected many hazards, got ${one.length}`);
  assert.deepEqual(one, two);
});

test('a different date gives a different run', () => {
  const today = dailyFingerprint('2026-12-17', 120);
  const tomorrow = dailyFingerprint('2026-12-18', 120);
  assert.notDeepEqual(today.map((h) => [h.lane, h.x]), tomorrow.map((h) => [h.lane, h.x]));
});

test('daily day key uses UTC, not local time', () => {
  // 23:30 on Dec 17 in UTC-5 is 04:30 UTC on Dec 18.
  assert.equal(L.utcDayKey(new Date('2026-12-17T23:30:00-05:00')), '2026-12-18');
  assert.equal(L.utcDayKey(new Date('2026-12-17T12:00:00Z')), '2026-12-17');
});

test('daily best is kept per day and resets on a new day', () => {
  const store = memoryStorage();
  assert.equal(L.saveDaily(store, '2026-12-17', 7), 7);
  assert.equal(L.saveDaily(store, '2026-12-17', 3), 7, 'a lower score does not replace the best');
  assert.equal(L.saveDaily(store, '2026-12-18', 2), 2, 'a new day starts from zero');
  assert.deepEqual(L.readDaily(store), { day: '2026-12-18', best: 2 });
});

test('daily run still works when storage fails or holds bad data', () => {
  assert.equal(L.saveDaily(failingStorage(), '2026-12-17', 5), 5, 'returns the score and never throws');
  const bad = memoryStorage();
  bad.setItem(C.DAILY_KEY, '{"day": 5, "best": "x"}');
  assert.deepEqual(L.readDaily(bad), { day: '', best: 0 });
  assert.deepEqual(L.readDaily(failingStorage()), { day: '', best: 0 });
});

test('comfort settings: shake and sparks default on, and survive a stored file without them', () => {
  const plain = L.normalizeSettings(null, false);
  assert.equal(plain.shake, true);
  assert.equal(plain.fx, true);
  const old = L.normalizeSettings({ sound: false, reducedMotion: true, highContrast: false }, false);
  assert.equal(old.sound, false, 'old saved values are kept');
  assert.equal(old.shake, true, 'missing field gets the default');
  assert.equal(old.fx, true);
  const off = L.normalizeSettings({ shake: false, fx: false }, false);
  assert.equal(off.shake, false);
  assert.equal(off.fx, false);
  const junk = L.normalizeSettings({ shake: 'yes', fx: 0 }, false);
  assert.equal(junk.shake, true, 'non-boolean values fall back to the default');
  assert.equal(junk.fx, true);
});

/* Same rule as botFlip, but it only says whether the bot wants to flip. */
function botWantsFlip(s) {
  const px = L.playerX(s);
  const band = s.speed * C.DANGER_SEC;
  const danger = (lane) => s.hazards.some((h) =>
    h.lane === lane && h.x > px - C.SIZE && h.x - (px + C.SIZE) < band);
  return danger(s.lane) && !danger(1 - s.lane);
}

/*
 * Plays a seeded bot run with taps for 60 s, then stops tapping so the run ends
 * in a death (a real saved ghost always ends in a death). Capped at 30 minutes.
 */
function recordedRun(seed) {
  const rng = L.seedRng(seed);
  const s = L.createState(960);
  const cap = Math.round(1800 / C.FIXED_STEP);
  const botSteps = Math.round(60 / C.FIXED_STEP);
  for (let i = 0; i < cap && s.status === 'playing'; i += 1) {
    if (i < botSteps && botWantsFlip(s)) {
      L.tap(s);
    }
    L.step(s, C.FIXED_STEP, rng);
  }
  assert.equal(s.status, 'dead', `bot run on seed ${seed} should end in a death`);
  return { seed, w: 960, taps: s.taps.slice(), score: L.scoreOf(s) };
}

test('ghost replay: the same seed and taps give the same score every time', () => {
  for (const seed of [1, 7, 4242]) {
    const rec = recordedRun(seed);
    assert.ok(rec.taps.length > 5, 'the bot should tap several times');
    const first = L.replayScore(rec);
    const second = L.replayScore(rec);
    assert.equal(first, second, 'two replays must match');
    assert.equal(first, rec.score, `replay must match the live run on seed ${seed}`);
  }
});

test('ghost is stored only when a replay reproduces the score', () => {
  const rec = recordedRun(99);
  const store = memoryStorage();
  assert.equal(L.saveGhost(store, { ...rec, score: rec.score + 1 }), false, 'wrong score is refused');
  assert.equal(L.readGhost(store), null);
  assert.equal(L.saveGhost(store, rec), true);
  const back = L.readGhost(store);
  assert.deepEqual(back.taps, rec.taps);
  assert.equal(back.seed, rec.seed);
});

test('ghost storage is capped and bad data is ignored', () => {
  const rec = recordedRun(5);
  const big = { ...rec, taps: new Array(C.GHOST_MAX_TAPS + 1).fill(0) };
  assert.equal(L.saveGhost(memoryStorage(), big), false, 'too many taps is refused');
  const store = memoryStorage();
  store.setItem(C.GHOST_KEY, JSON.stringify({ score: 3, seed: 1, w: 960, taps: [5, 2] }));
  assert.equal(L.readGhost(store), null, 'taps must not go backwards');
  store.setItem(C.GHOST_KEY, 'not json');
  assert.equal(L.readGhost(store), null);
  assert.equal(L.readGhost(failingStorage()), null, 'failing storage reads as no ghost');
  assert.equal(L.saveGhost(failingStorage(), rec), false, 'failing storage never throws');
});

test('ghost setting defaults to on and survives a stored file without it', () => {
  assert.equal(L.normalizeSettings(null, false).ghost, true);
  assert.equal(L.normalizeSettings({ sound: true }, false).ghost, true);
  assert.equal(L.normalizeSettings({ ghost: false }, false).ghost, false);
});

test('shield: one is earned every 10 dodges and only one can be held', () => {
  const s = L.createState(960);
  const px = L.playerX(s);
  s.passed = 9;
  s.hazards.push({ id: 1, lane: 1, x: px - C.SIZE - 5, passed: false });
  L.step(s, C.FIXED_STEP, () => 0.99);
  assert.equal(s.passed, 10);
  assert.equal(s.shields, 1, 'the 10th dodge earns a shield');
  s.passed = 19;
  s.hazards.push({ id: 2, lane: 1, x: px - C.SIZE - 5, passed: false });
  L.step(s, C.FIXED_STEP, () => 0.99);
  assert.equal(s.passed, 20);
  assert.equal(s.shields, 1, 'a second shield is not held on top of the first');
});

test('shield absorbs one hit, the hazard is removed, and the run goes on', () => {
  const s = L.createState(960);
  const px = L.playerX(s);
  s.shields = 1;
  s.hazards.push({ id: 3, lane: 0, x: px, passed: false });
  const events = L.step(s, C.FIXED_STEP, () => 0.99);
  assert.equal(s.status, 'playing', 'the shield stops the death');
  assert.equal(s.shields, 0, 'the shield is used up');
  assert.ok(events.includes('absorb'));
  assert.equal(s.hazards.length, 0, 'the hazard that was hit is gone');
  L.step(s, C.FIXED_STEP, () => 0.99);
  assert.equal(s.status, 'playing', 'no second hit from the same hazard');
});

test('without a shield the same hit is a death', () => {
  const s = L.createState(960);
  const px = L.playerX(s);
  s.hazards.push({ id: 4, lane: 0, x: px, passed: false });
  const events = L.step(s, C.FIXED_STEP, () => 0.99);
  assert.equal(s.status, 'dead');
  assert.ok(events.includes('death'));
});

test('mirror phase timing: warning, 5 s on, every 25 s from 25 s', () => {
  assert.equal(L.phaseOf(10), 'off');
  assert.equal(L.phaseOf(23.9), 'off');
  assert.equal(L.phaseOf(24.2), 'warn');
  assert.equal(L.phaseOf(25), 'on');
  assert.equal(L.phaseOf(29.9), 'on');
  assert.equal(L.phaseOf(30.5), 'off');
  assert.equal(L.phaseOf(49.5), 'warn');
  assert.equal(L.phaseOf(50), 'on');
  assert.equal(L.phaseOf(55.5), 'off');
});

test('mirror phase flips the lane of new hazards, and only in the phase', () => {
  const spawnLane = (t) => {
    const s = L.createState(960);
    s.t = t;
    s.spawnIn = 0;
    L.step(s, C.FIXED_STEP, () => 0.1);   // rng 0.1 would pick lane 0
    assert.equal(s.hazards.length, 1, 'one hazard spawned');
    return s.hazards[0].lane;
  };
  assert.equal(spawnLane(10), 0, 'outside the phase: lane 0');
  assert.equal(spawnLane(26), 1, 'inside the phase: the other lane');
});

test('bot survives through several mirror phases on 20 seeds (fair with phases on)', () => {
  for (let seed = 1; seed <= 20; seed += 1) {
    const { s, arrivals } = runBot(seed * 53, 150);
    assert.equal(s.status, 'playing', `bot died on seed ${seed * 53} after ${s.passed} dodges`);
    for (let i = 1; i < arrivals.length; i += 1) {
      assert.ok(arrivals[i] - arrivals[i - 1] >= 0.5, `short gap on seed ${seed * 53}`);
    }
  }
});

test('fairness: daily dates across a year are all passable by the bot', () => {
  for (let day = 0; day < 365; day += 12) {
    const key = new Date(Date.UTC(2026, 0, 1) + day * 86400000).toISOString().slice(0, 10);
    const rng = L.seedRng(L.dailySeed(key));
    const s = L.createState(960);
    const px = L.playerX(s);
    const arrivals = [];
    const seen = new Set();
    const steps = Math.round(90 / C.FIXED_STEP);
    for (let i = 0; i < steps && s.status === 'playing'; i += 1) {
      botFlip(s);
      L.step(s, C.FIXED_STEP, rng);
      for (const h of s.hazards) {
        if (!seen.has(h.id) && h.x <= px + C.SIZE) {
          seen.add(h.id);
          arrivals.push(s.t);
        }
      }
    }
    assert.equal(s.status, 'playing', `bot died on daily run ${key} after ${s.passed} dodges`);
    for (let i = 1; i < arrivals.length; i += 1) {
      assert.ok(arrivals[i] - arrivals[i - 1] >= 0.5, `short gap on ${key}`);
    }
  }
});

/* ---------- runner ---------- */

let failed = 0;
for (const t of tests) {
  try {
    t.fn();
    console.log('PASS  ' + t.name);
  } catch (err) {
    failed += 1;
    console.log('FAIL  ' + t.name);
    console.log('      ' + String(err && err.message ? err.message : err).split('\n')[0]);
  }
}
console.log('');
console.log(`${tests.length - failed} of ${tests.length} tests passed`);
if (failed > 0) {
  process.exitCode = 1;
}
