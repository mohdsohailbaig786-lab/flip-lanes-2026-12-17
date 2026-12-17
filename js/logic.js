/*
 * Flip Lanes - pure game logic.
 * No DOM, no canvas, no network. Storage is passed in, so tests can use a fake.
 * Works in the browser (window.FlipLanesLogic) and in Node (module.exports).
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  root.FlipLanesLogic = api;
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var CONFIG = {
    WORLD_H: 540,            // world height in units; width follows the screen shape
    MIN_ASPECT: 0.56,        // narrowest world (portrait phones)
    MAX_ASPECT: 2.0,         // widest world (very wide screens)
    PLAYER_X_FRAC: 0.2,      // player sits at 20% of world width
    SIZE: 34,                // hazard and player box size (units)
    LANE_Y_FRAC: [0.36, 0.64],
    BASE_SPEED: 260,         // units per second at the start
    MAX_SPEED: 520,
    SPEED_TIER_EVERY: 12,    // speed goes up one tier every 12 dodged hazards
    SPEED_TIER_STEP: 0.07,   // +7% per tier
    FIRST_GAP_SEC: 1.0,      // quiet time before the first hazard
    MIRROR_AFTER: 3,         // mirror pattern starts after 3 dodges
    MIRROR_CHANCE: 0.3,
    MIRROR_DELAY_SEC: 0.6,   // the reflected hazard arrives this much later, in the other lane
    GAP_MIN_SEC: 0.8,
    GAP_FLOOR_SEC: 0.6,      // gaps never get shorter than this
    GAP_RANGE_SEC: 0.4,
    DANGER_SEC: 0.12,        // reaction window used by tests and the bot
    NEAR_MISS_PX: 12,        // a flip that leaves a hazard this close to the player is a near miss (starting value, tuning guess)
    TAP_BUFFER_SEC: 0.12,    // an early tap into a blocked lane is kept this long (tuning guess, test 80 to 150 ms)
    FIXED_STEP: 1 / 60,      // fixed timestep for game logic
    MAX_FRAME_SEC: 0.25,     // frame time cap so a slow tab cannot explode the loop
    BEST_KEY: 'flip-lanes.best',
    STREAK_KEY: 'flip-lanes.streak',
    SETTINGS_KEY: 'flip-lanes.settings',
    DAILY_KEY: 'flip-lanes.daily',
    GHOST_KEY: 'flip-lanes.ghost',
    GHOST_MAX_TAPS: 600,     // a saved ghost keeps at most this many taps (about 10 minutes of tapping)
    GHOST_MAX_TICKS: 216000, // replay stops after an hour of game time, a safety limit
    SHIELD_EVERY: 10,        // one shield for every 10 dodges
    MAX_SHIELDS: 1,          // at most one shield is held at a time
    PHASE_START_SEC: 25,     // mirror phase: first one starts at 25 s
    PHASE_LEN_SEC: 5,        // each mirror phase lasts 5 s
    PHASE_EVERY_SEC: 25,     // and comes back every 25 s
    PHASE_WARN_SEC: 1        // a 1 s warning comes before each phase
  };

  function clamp(v, lo, hi) {
    return Math.min(hi, Math.max(lo, v));
  }

  /* ---------- layout ---------- */

  function worldWidthFor(viewW, viewH) {
    var aspect = viewH > 0 ? viewW / viewH : 16 / 9;
    aspect = clamp(aspect, CONFIG.MIN_ASPECT, CONFIG.MAX_ASPECT);
    return Math.round(CONFIG.WORLD_H * aspect);
  }

  function layoutFor(viewW, viewH) {
    var W = worldWidthFor(viewW, viewH);
    var H = CONFIG.WORLD_H;
    var scale = Math.min(viewW / W, viewH / H);
    return {
      W: W,
      H: H,
      scale: scale,
      cssW: Math.floor(W * scale),
      cssH: Math.floor(H * scale)
    };
  }

  /* ---------- difficulty ---------- */

  function speedFor(passed) {
    var tier = Math.floor(passed / CONFIG.SPEED_TIER_EVERY);
    return Math.min(CONFIG.MAX_SPEED, CONFIG.BASE_SPEED * (1 + CONFIG.SPEED_TIER_STEP * tier));
  }

  function gapSecFor(passed, rng) {
    var tier = Math.floor(passed / CONFIG.SPEED_TIER_EVERY);
    var lo = Math.max(CONFIG.GAP_FLOOR_SEC, CONFIG.GAP_MIN_SEC - 0.02 * tier);
    return lo + rng() * CONFIG.GAP_RANGE_SEC;
  }

  /* ---------- run state ---------- */

  function playerX(s) {
    return s.W * CONFIG.PLAYER_X_FRAC;
  }

  function createState(worldW) {
    return {
      W: worldW,
      t: 0,
      status: 'playing',      // 'playing' or 'dead'
      lane: 0,                // 0 = top, 1 = bottom
      passed: 0,              // hazards dodged = score
      flips: 0,
      hazards: [],
      spawnIn: CONFIG.FIRST_GAP_SEC,
      nextId: 1,
      speed: CONFIG.BASE_SPEED,
      mirrors: 0,
      deathBy: null,
      pending: 0,             // seconds a queued tap is still kept (0 = nothing queued)
      nearMisses: 0,          // close flips: each hazard counts once, adds 1 to the score
      shields: 0,             // shields held (absorbs one hit each)
      phase: 'off',           // mirror phase: 'off', 'warn' or 'on'
      ticks: 0,               // fixed steps taken so far (used to replay a run)
      taps: []                // tick number of every accepted tap (the ghost log)
    };
  }

  /* Score = dodged hazards plus near misses. Speed still follows dodges only. */
  function scoreOf(s) {
    return s.passed + s.nearMisses;
  }

  /*
   * Change lane. If a hazard in the lane being left is still ahead of the
   * player but within NEAR_MISS_PX of the hit box, that is a near miss (once).
   */
  function switchLane(s) {
    var px = playerX(s);
    var i;
    for (i = 0; i < s.hazards.length; i += 1) {
      var h = s.hazards[i];
      var gap = (h.x - px) - CONFIG.SIZE;
      if (!h.passed && !h.near && h.lane === s.lane && gap >= 0 && gap < CONFIG.NEAR_MISS_PX) {
        h.near = true;
        s.nearMisses += 1;
      }
    }
    s.lane = 1 - s.lane;
    s.flips += 1;
  }

  function flip(s) {
    if (!s || s.status !== 'playing') {
      return false;
    }
    switchLane(s);
    return true;
  }

  /* True when a hazard in that lane overlaps the player right now (same test as collision). */
  function laneBlocked(s, lane) {
    var px = playerX(s);
    return s.hazards.some(function (h) {
      return h.lane === lane && Math.abs(h.x - px) < CONFIG.SIZE;
    });
  }

  function makeHazard(s, lane, x) {
    return { id: s.nextId++, lane: lane, x: x, passed: false };
  }

  /* Mirror phase timing: 'warn' a second before, 'on' for 5 s, every 25 s from 25 s. */
  function phaseOf(t) {
    var rel = t - CONFIG.PHASE_START_SEC;
    if (rel < 0) {
      return t >= CONFIG.PHASE_START_SEC - CONFIG.PHASE_WARN_SEC ? 'warn' : 'off';
    }
    var m = rel % CONFIG.PHASE_EVERY_SEC;
    if (m < CONFIG.PHASE_LEN_SEC) {
      return 'on';
    }
    if (m >= CONFIG.PHASE_EVERY_SEC - CONFIG.PHASE_WARN_SEC) {
      return 'warn';
    }
    return 'off';
  }

  function spawnGroup(s, rng) {
    var x0 = s.W + CONFIG.SIZE;
    var lane = rng() < 0.5 ? 0 : 1;
    if (s.phase === 'on') {
      lane = 1 - lane;     // mirror phase: every new hazard comes in the other lane (same timing, same rng use)
    }
    s.hazards.push(makeHazard(s, lane, x0));
    if (s.passed >= CONFIG.MIRROR_AFTER && rng() < CONFIG.MIRROR_CHANCE) {
      // Reflected hazard: same shape of pattern, other lane, a short beat later.
      s.hazards.push(makeHazard(s, 1 - lane, x0 + s.speed * CONFIG.MIRROR_DELAY_SEC));
      s.mirrors += 1;
      s.spawnIn = CONFIG.MIRROR_DELAY_SEC + gapSecFor(s.passed, rng);
    } else {
      s.spawnIn = gapSecFor(s.passed, rng);
    }
  }

  /*
   * One tap from the player. Returns 'flip' (lane changed now), 'queued'
   * (the other lane is blocked: the tap is kept for TAP_BUFFER_SEC) or 'none'.
   * Only one tap is ever kept; a second tap just restarts the same window.
   */
  function tap(s) {
    if (!s || s.status !== 'playing') {
      return 'none';
    }
    s.taps.push(s.ticks);
    if (!laneBlocked(s, 1 - s.lane)) {
      flip(s);
      s.pending = 0;
      return 'flip';
    }
    s.pending = CONFIG.TAP_BUFFER_SEC;
    return 'queued';
  }

  /*
   * Advance the run by dt seconds. Returns an array of events:
   * 'pass' (a hazard was dodged) and 'death' (player hit a hazard).
   */
  function step(s, dt, rng) {
    var events = [];
    if (!s || s.status !== 'playing') {
      return events;
    }
    rng = rng || Math.random;
    s.ticks += 1;
    s.t += dt;
    var phase = phaseOf(s.t);
    if (phase !== s.phase) {
      if (phase === 'warn') {
        events.push('phase_warn');
      } else if (phase === 'on') {
        events.push('phase_on');
      }
      s.phase = phase;
    }
    s.speed = speedFor(s.passed);
    var i;
    for (i = 0; i < s.hazards.length; i += 1) {
      s.hazards[i].x -= s.speed * dt;
    }
    s.spawnIn -= dt;
    if (s.spawnIn <= 0) {
      spawnGroup(s, rng);
    }
    if (s.pending > 0) {
      // A kept tap flips as soon as the other lane is clear, before the collision check.
      if (!laneBlocked(s, 1 - s.lane)) {
        switchLane(s);
        s.pending = 0;
      } else {
        s.pending = Math.max(0, s.pending - dt);
      }
    }
    var px = playerX(s);
    for (i = 0; i < s.hazards.length; i += 1) {
      var h = s.hazards[i];
      if (h.spent) {
        continue;
      }
      if (!h.passed && h.x < px - CONFIG.SIZE) {
        h.passed = true;
        s.passed += 1;
        events.push('pass');
        if (s.passed % CONFIG.SHIELD_EVERY === 0 && s.shields < CONFIG.MAX_SHIELDS) {
          s.shields += 1;
          events.push('shield');
        }
      }
      if (h.lane === s.lane && Math.abs(h.x - px) < CONFIG.SIZE) {
        if (s.shields > 0) {
          // The shield absorbs this one hit: the hazard is removed and the run goes on.
          s.shields -= 1;
          h.spent = true;
          events.push('absorb');
          continue;
        }
        s.status = 'dead';
        s.deathBy = h.id;
        events.push('death');
        break;
      }
    }
    s.hazards = s.hazards.filter(function (hz) {
      return !hz.spent && hz.x > -CONFIG.SIZE * 2;
    });
    return events;
  }

  /* ---------- ghost of the best run (replay of taps on the same seed) ---------- */

  /*
   * A replay starts from the same seed and world width, and applies each saved
   * tap at the same tick. The rules are deterministic, so the replay is the same run.
   */
  function makeReplay(seed, worldW, taps) {
    return { s: createState(worldW), rng: seedRng(seed), taps: taps, next: 0 };
  }

  function replayStep(r, dt) {
    var s = r.s;
    while (r.next < r.taps.length && r.taps[r.next] <= s.ticks) {
      if (r.taps[r.next] === s.ticks) {
        tap(s);
      }
      r.next += 1;
    }
    return step(s, dt, r.rng);
  }

  /* Plays a saved ghost to its end and returns the score it reaches. */
  function replayScore(rec) {
    var r = makeReplay(rec.seed, rec.w, rec.taps);
    while (r.s.status === 'playing' && r.s.ticks < CONFIG.GHOST_MAX_TICKS) {
      replayStep(r, CONFIG.FIXED_STEP);
    }
    return scoreOf(r.s);
  }

  function validGhost(rec) {
    if (!rec || typeof rec !== 'object') {
      return false;
    }
    if (typeof rec.score !== 'number' || !isFinite(rec.score) || rec.score < 0 || Math.floor(rec.score) !== rec.score) {
      return false;
    }
    if (typeof rec.seed !== 'number' || Math.floor(rec.seed) !== rec.seed || rec.seed < 0 || rec.seed > 4294967295) {
      return false;
    }
    if (typeof rec.w !== 'number' || !isFinite(rec.w) || rec.w <= 0) {
      return false;
    }
    if (!Array.isArray(rec.taps) || rec.taps.length > CONFIG.GHOST_MAX_TAPS) {
      return false;
    }
    var i;
    for (i = 0; i < rec.taps.length; i += 1) {
      var t = rec.taps[i];
      if (typeof t !== 'number' || Math.floor(t) !== t || t < 0 || (i > 0 && t < rec.taps[i - 1])) {
        return false;
      }
    }
    return true;
  }

  /* Returns the stored ghost, or null when there is none or it is not valid. */
  function readGhost(storage) {
    var v = readJSON(storage, CONFIG.GHOST_KEY, null);
    return validGhost(v) ? v : null;
  }

  /*
   * Saves a finished run as the ghost, but only after a replay reproduces its
   * score exactly. Returns true when saved. Never throws.
   */
  function saveGhost(storage, rec) {
    if (!validGhost(rec) || replayScore(rec) !== rec.score) {
      return false;
    }
    return writeJSON(storage, CONFIG.GHOST_KEY, { score: rec.score, seed: rec.seed, w: rec.w, taps: rec.taps });
  }

  /* ---------- storage (always safe: storage may be null or throw) ---------- */

  function readJSON(storage, key, fallback) {
    try {
      if (!storage) {
        return fallback;
      }
      var raw = storage.getItem(key);
      if (raw === null || raw === undefined) {
        return fallback;
      }
      var v = JSON.parse(raw);
      return v === null || v === undefined ? fallback : v;
    } catch (e) {
      return fallback;
    }
  }

  function writeJSON(storage, key, value) {
    try {
      if (!storage) {
        return false;
      }
      storage.setItem(key, JSON.stringify(value));
      return true;
    } catch (e) {
      return false;
    }
  }

  function loadBest(storage) {
    var v = readJSON(storage, CONFIG.BEST_KEY, 0);
    return typeof v === 'number' && isFinite(v) && v >= 0 ? Math.floor(v) : 0;
  }

  /* Returns the best score after the save. Never throws. */
  function saveBest(storage, score) {
    var current = loadBest(storage);
    if (score > current) {
      writeJSON(storage, CONFIG.BEST_KEY, score);
      return score;
    }
    return current;
  }

  /* ---------- seeded runs (daily challenge) ---------- */

  /* mulberry32: small deterministic generator, returns floats in [0, 1). */
  function seedRng(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* FNV-1a 32-bit hash of a string. */
  function hashString(str) {
    var h = 2166136261;
    var i;
    for (i = 0; i < str.length; i += 1) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return h >>> 0;
  }

  /* UTC calendar day, so every player gets the same daily run on the same date. */
  function utcDayKey(date) {
    return date.getUTCFullYear() + '-' + pad2(date.getUTCMonth() + 1) + '-' + pad2(date.getUTCDate());
  }

  function dailySeed(key) {
    return hashString('flip-lanes-daily-' + key);
  }

  /* Stored as {day, best} for today's daily run only. Bad data reads as empty. */
  function readDaily(storage) {
    var v = readJSON(storage, CONFIG.DAILY_KEY, null);
    if (!v || typeof v.day !== 'string' || typeof v.best !== 'number' || !isFinite(v.best) || v.best < 0) {
      return { day: '', best: 0 };
    }
    return { day: v.day, best: Math.floor(v.best) };
  }

  /* Returns the best daily score for dayKey after the save. Never throws. */
  function saveDaily(storage, dayKey, score) {
    var rec = readDaily(storage);
    var best = rec.day === dayKey ? rec.best : 0;
    if (score > best) {
      best = score;
      writeJSON(storage, CONFIG.DAILY_KEY, { day: dayKey, best: best });
    }
    return best;
  }

  /* ---------- daily streak hook ---------- */

  function pad2(n) {
    return n < 10 ? '0' + n : String(n);
  }

  function dayKey(date) {
    return date.getFullYear() + '-' + pad2(date.getMonth() + 1) + '-' + pad2(date.getDate());
  }

  function prevDayKey(key) {
    var p = key.split('-');
    var d = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2]) - 86400000);
    return d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1) + '-' + pad2(d.getUTCDate());
  }

  function normalizeStreak(rec) {
    var last = rec && typeof rec.last === 'string' ? rec.last : '';
    var count = rec && typeof rec.count === 'number' && rec.count > 0 ? Math.floor(rec.count) : 0;
    return { last: last, count: count };
  }

  function nextStreak(rec, todayKey) {
    var r = normalizeStreak(rec);
    if (r.last === todayKey) {
      return r;
    }
    if (r.last && r.last === prevDayKey(todayKey)) {
      return { last: todayKey, count: r.count + 1 };
    }
    return { last: todayKey, count: 1 };
  }

  function activeStreak(rec, todayKey) {
    var r = normalizeStreak(rec);
    if (r.last === todayKey || (r.last && r.last === prevDayKey(todayKey))) {
      return r.count;
    }
    return 0;
  }

  function readStreak(storage) {
    return normalizeStreak(readJSON(storage, CONFIG.STREAK_KEY, null));
  }

  /* ---------- settings ---------- */

  function normalizeSettings(obj, prefersReducedMotion) {
    obj = obj || {};
    return {
      sound: typeof obj.sound === 'boolean' ? obj.sound : true,
      reducedMotion: typeof obj.reducedMotion === 'boolean' ? obj.reducedMotion : !!prefersReducedMotion,
      highContrast: typeof obj.highContrast === 'boolean' ? obj.highContrast : false,
      shake: typeof obj.shake === 'boolean' ? obj.shake : true,   // screen shake on death
      ghost: typeof obj.ghost === 'boolean' ? obj.ghost : true,   // faint outline of the best run
      fx: typeof obj.fx === 'boolean' ? obj.fx : true             // sparks and white flash
    };
  }

  return {
    CONFIG: CONFIG,
    clamp: clamp,
    worldWidthFor: worldWidthFor,
    layoutFor: layoutFor,
    speedFor: speedFor,
    gapSecFor: gapSecFor,
    playerX: playerX,
    createState: createState,
    flip: flip,
    tap: tap,
    scoreOf: scoreOf,
    laneBlocked: laneBlocked,
    step: step,
    readJSON: readJSON,
    writeJSON: writeJSON,
    loadBest: loadBest,
    seedRng: seedRng,
    phaseOf: phaseOf,
    makeReplay: makeReplay,
    replayStep: replayStep,
    replayScore: replayScore,
    readGhost: readGhost,
    saveGhost: saveGhost,
    hashString: hashString,
    utcDayKey: utcDayKey,
    dailySeed: dailySeed,
    readDaily: readDaily,
    saveDaily: saveDaily,
    saveBest: saveBest,
    dayKey: dayKey,
    prevDayKey: prevDayKey,
    nextStreak: nextStreak,
    activeStreak: activeStreak,
    readStreak: readStreak,
    normalizeSettings: normalizeSettings
  };
}));
