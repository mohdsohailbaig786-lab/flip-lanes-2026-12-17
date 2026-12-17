/*
 * Flip Lanes - browser glue: canvas drawing, input, screens, audio, loop.
 * All rules live in logic.js. This file only shows and routes.
 */
(function () {
  'use strict';

  var L = window.FlipLanesLogic;
  var C = L.CONFIG;
  var PF = window.FLPlatform || {};
  var doc = document;
  var stage = doc.getElementById('stage');
  var canvas = doc.getElementById('view');
  var ctx = canvas.getContext('2d');
  var hud = doc.getElementById('hud');
  var scoreEl = doc.getElementById('score');
  var hudBest = doc.getElementById('hud-best');
  var muteBtn = doc.getElementById('mute-btn');
  var COLORS = { cyan: '#4fd8ff', orange: '#ff9d4d' };
  var HC = { cyan: '#ffff00', orange: '#ffffff' };
  var DEATH_OVERLAY_SEC = 0.45;
  var RETRY_LOCK_SEC = 0.2;

  /* ---------- storage and settings ---------- */

  var storage = (function () {
    try {
      var s = window.localStorage;
      s.setItem('__fl_probe', '1');
      s.removeItem('__fl_probe');
      return s;
    } catch (e) {
      return null;
    }
  }());

  var prefersReduced = false;
  try {
    prefersReduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  } catch (e) {
    prefersReduced = false;
  }

  var settings = L.normalizeSettings(L.readJSON(storage, C.SETTINGS_KEY, null), prefersReduced);
  var bestScore = L.loadBest(storage);
  var streakRec = L.readStreak(storage);

  function saveSettings() {
    L.writeJSON(storage, C.SETTINGS_KEY, settings);
  }

  /* ---------- audio (WebAudio, generated sounds, unlocked on first gesture) ---------- */

  var audio = { ctx: null, master: null };

  function ensureAudio() {
    try {
      if (!audio.ctx) {
        var AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) {
          return;
        }
        audio.ctx = new AC();
        audio.master = audio.ctx.createGain();
        audio.master.connect(audio.ctx.destination);
      }
      if (audio.ctx.state === 'suspended') {
        audio.ctx.resume();
      }
      audio.master.gain.value = settings.sound ? 0.2 : 0;
    } catch (e) {
      audio.ctx = null;
    }
  }

  function tone(freq, dur, type, slideTo) {
    if (!settings.sound || !audio.ctx || audio.ctx.state !== 'running') {
      return;
    }
    try {
      var t0 = audio.ctx.currentTime;
      var osc = audio.ctx.createOscillator();
      var g = audio.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t0);
      if (slideTo) {
        osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
      }
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.6, t0 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(g);
      g.connect(audio.master);
      osc.start(t0);
      osc.stop(t0 + dur + 0.02);
    } catch (e) {
      /* audio is optional */
    }
  }

  function playSound(name) {
    if (name === 'flip') { tone(660, 0.08, 'square', 990); }
    if (name === 'pass') { tone(880, 0.05, 'sine'); }
    if (name === 'death') { tone(220, 0.4, 'sawtooth', 40); }
    if (name === 'start') { tone(520, 0.12, 'triangle', 780); }
    if (name === 'near') { tone(1320, 0.07, 'triangle', 1760); }
    if (name === 'shield') { tone(660, 0.09, 'sine', 990); }
    if (name === 'warn') { tone(440, 0.08, 'square', 440); }
    if (name === 'phase') { tone(330, 0.16, 'sawtooth', 220); }
    if (name === 'absorb') { tone(220, 0.12, 'square', 140); }
  }

  /* ---------- state ---------- */

  var view = { W: 960, H: 540, scale: 1, dpr: 1 };
  var mode = 'menu';          // menu | playing | paused | dying | over | settings | error
  var settingsReturn = 'menu';
  var state = null;
  var acc = 0;
  var lastT = 0;
  var deathT = 0;
  var overT = 0;
  var lastScore = 0;
  var newBest = false;
  var shake = 0;
  var flash = 0;
  var particles = [];
  var playerY = 0;
  var shownScore = -1;
  var rafId = 0;

  function laneY(lane) {
    return view.H * C.LANE_Y_FRAC[lane];
  }

  function resize() {
    var lay = L.layoutFor(window.innerWidth, window.innerHeight);
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.style.width = lay.cssW + 'px';
    canvas.style.height = lay.cssH + 'px';
    canvas.width = Math.max(1, Math.round(lay.cssW * dpr));
    canvas.height = Math.max(1, Math.round(lay.cssH * dpr));
    view = { W: lay.W, H: lay.H, scale: lay.scale, dpr: dpr };
    if (state) {
      state.W = lay.W;
    }
  }

  /* ---------- screens and HUD ---------- */

  function showScreen(name) {
    var screens = doc.querySelectorAll('.screen');
    var i;
    for (i = 0; i < screens.length; i += 1) {
      screens[i].classList.add('hidden');
    }
    if (name) {
      var target = doc.getElementById('screen-' + name);
      target.classList.remove('hidden');
      var primary = target.querySelector('[data-primary]');
      if (primary) {
        primary.focus({ preventScroll: true });
      }
    }
    hud.classList.toggle('hidden', !(mode === 'playing' || mode === 'paused' || mode === 'dying' || mode === 'over'));
  }

  function refreshMuteButton() {
    muteBtn.textContent = settings.sound ? 'Sound on' : 'Muted';
    muteBtn.setAttribute('aria-pressed', settings.sound ? 'false' : 'true');
    if (audio.master) {
      audio.master.gain.value = settings.sound ? 0.2 : 0;
    }
  }

  function applySettingsUI() {
    doc.body.classList.toggle('hc', settings.highContrast);
    doc.getElementById('set-sound').checked = settings.sound;
    doc.getElementById('set-motion').checked = settings.reducedMotion;
    doc.getElementById('set-contrast').checked = settings.highContrast;
    doc.getElementById('set-shake').checked = settings.shake;
    doc.getElementById('set-fx').checked = settings.fx;
    doc.getElementById('set-ghost').checked = settings.ghost;
    refreshMuteButton();
  }

  function updateStartInfo() {
    var today = L.dayKey(new Date());
    var days = L.activeStreak(streakRec, today);
    doc.getElementById('start-streak').textContent = days > 0
      ? 'Streak: ' + days + (days === 1 ? ' day' : ' days') + ' in a row'
      : 'Play today to start a streak.';
    doc.getElementById('start-best').textContent = 'Best score: ' + bestScore;
    var daily = L.readDaily(storage);
    var todayUtc = L.utcDayKey(new Date());
    dailyBest = daily.day === todayUtc ? daily.best : 0;
    doc.getElementById('start-daily').textContent = "Today's daily run best: " + dailyBest;
  }

  function goMenu() {
    mode = 'menu';
    state = null;
    particles = [];
    updateStartInfo();
    showScreen('start');
    PF.gameplayStop();
  }

  function updateHud() {
    if (!state) {
      return;
    }
    var score = L.scoreOf(state);
    if (score !== shownScore) {
      shownScore = score;
      scoreEl.textContent = String(score);
    }
    var extra = '';
    if (state.shields > 0) {
      extra += '  |  Shield ready';
    }
    if (state.phase === 'warn') {
      extra += '  |  Mirror soon';
    } else if (state.phase === 'on') {
      extra += '  |  MIRROR ON';
    }
    hudBest.textContent = 'Best ' + Math.max(bestScore, score) + extra;
  }

  /* ---------- run control ---------- */

  var dailyRun = false;
  var rng = Math.random;
  var dailyBest = 0;
  var runSeed = 0;
  var ghostReplay = null;

  function startRun(daily) {
    ensureAudio();
    dailyRun = daily === true;
    if (dailyRun) {
      runSeed = L.dailySeed(L.utcDayKey(new Date()));
    } else {
      runSeed = Math.floor(Math.random() * 4294967296) >>> 0;
    }
    rng = L.seedRng(runSeed);
    state = L.createState(view.W);
    // The ghost only plays on the same world width it was recorded on.
    var gr = dailyRun || !settings.ghost ? null : L.readGhost(storage);
    ghostReplay = gr && gr.w === view.W ? L.makeReplay(gr.seed, gr.w, gr.taps) : null;
    mode = 'playing';
    acc = 0;
    deathT = 0;
    overT = 0;
    newBest = false;
    shake = 0;
    flash = 0;
    particles = [];
    pops = [];
    playerY = laneY(state.lane);
    shownScore = -1;
    lastT = performance.now();
    streakRec = L.nextStreak(streakRec, L.dayKey(new Date()));
    L.writeJSON(storage, C.STREAK_KEY, streakRec);
    showScreen(null);
    playSound('start');
    PF.gameplayStart();
  }

  function pauseGame() {
    if (mode !== 'playing') {
      return;
    }
    mode = 'paused';
    showScreen('pause');
    PF.gameplayStop();
  }

  function resumeGame() {
    if (mode !== 'paused') {
      return;
    }
    mode = 'playing';
    acc = 0;
    lastT = performance.now();
    showScreen(null);
    PF.gameplayStart();
  }

  function flipNow() {
    if (mode !== 'playing' || !state) {
      return;
    }
    var before = state.nearMisses;
    if (L.tap(state) === 'flip') {
      playSound('flip');
      burst(playerX(), laneY(state.lane) , state.lane === 0 ? 'cyan' : 'orange', settings.reducedMotion ? 3 : 8);
      if (state.nearMisses > before) {
        nearPop();
      }
    }
  }

  /* Text pops: a word and a ring (shape, not colour alone). Shorter with reduced motion. */
  var pops = [];
  function popText(text, rise, colour) {
    pops.push({ x: playerX(), y: laneY(state.lane), text: text, rise: rise, colour: colour,
      life: settings.reducedMotion ? 0.35 : 0.6 });
  }
  function nearPop() {
    playSound('near');
    popText('+1 CLOSE', C.SIZE + 6, '#fff');
    burst(playerX(), laneY(state.lane), state.lane === 0 ? 'cyan' : 'orange', settings.reducedMotion ? 4 : 12);
  }

  function onDeath() {
    mode = 'dying';
    deathT = 0;
    acc = 0;
    lastScore = L.scoreOf(state);
    var before = bestScore;
    bestScore = L.saveBest(storage, lastScore);
    newBest = lastScore > 0 && lastScore > before;
    if (dailyRun) {
      dailyBest = L.saveDaily(storage, L.utcDayKey(new Date()), lastScore);
    } else if (newBest) {
      L.saveGhost(storage, { score: lastScore, seed: runSeed, w: state.W, taps: state.taps });
    }
    playSound('death');
    if (!settings.reducedMotion && settings.shake) {
      shake = 0.35;
    }
    flash = settings.fx ? 0.12 : 0;
    burst(playerX(), laneY(state.lane), state.lane === 0 ? 'cyan' : 'orange', settings.reducedMotion ? 6 : 22);
    PF.gameplayStop();
  }

  function showGameOver() {
    mode = 'over';
    overT = 0;
    doc.getElementById('over-score').textContent = 'Score: ' + lastScore;
    doc.getElementById('over-best').textContent = 'Best score: ' + bestScore;
    doc.getElementById('over-note').textContent = dailyRun
      ? 'Daily run. Today\'s best: ' + dailyBest
      : (newBest ? 'New best score!' : '');
    showScreen('over');
    if (newBest) {
      PF.happyTime();
    }
  }

  function retryIfReady() {
    if (mode === 'over' && overT >= RETRY_LOCK_SEC) {
      startRun(dailyRun);
    }
  }

  function playerX() {
    return state ? L.playerX(state) : view.W * C.PLAYER_X_FRAC;
  }

  /* ---------- particles and juice ---------- */

  function burst(x, y, colour, count) {
    var i;
    var speedMul = settings.reducedMotion ? 0.4 : 1;
    if (!settings.fx) {
      return;                          // sparks are optional; the score and text cues are not
    }
    for (i = 0; i < count; i += 1) {
      var a = Math.random() * Math.PI * 2;
      var sp = (60 + Math.random() * 200) * speedMul;
      particles.push({
        x: x, y: y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 40,
        life: 0.35 + Math.random() * 0.35,
        max: 0.7,
        size: 2 + Math.random() * 3,
        colour: colour
      });
    }
  }

  function visualUpdate(dt) {
    if (state) {
      var target = laneY(state.lane);
      if (settings.reducedMotion) {
        playerY = target;
      } else {
        playerY += (target - playerY) * Math.min(1, dt * 18);
      }
    }
    var i;
    for (i = particles.length - 1; i >= 0; i -= 1) {
      var p = particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 600 * dt;
      p.life -= dt;
      if (p.life <= 0) {
        particles.splice(i, 1);
      }
    }
    shake = Math.max(0, shake - dt);
    flash = Math.max(0, flash - dt * 3);
    var k;
    for (k = pops.length - 1; k >= 0; k -= 1) {
      pops[k].life -= dt;
      if (pops[k].life <= 0) {
        pops.splice(k, 1);
      }
    }
  }

  /* ---------- rules step (fixed timestep) ---------- */

  function fixedUpdate(dt) {
    if (ghostReplay) {
      L.replayStep(ghostReplay, dt);
    }
    var events = L.step(state, dt, rng);
    var i;
    for (i = 0; i < events.length; i += 1) {
      if (events[i] === 'pass') {
        playSound('pass');
      } else if (events[i] === 'shield') {
        playSound('shield');
        popText('SHIELD READY', C.SIZE * 2.4, '#fff');
      } else if (events[i] === 'phase_warn') {
        playSound('warn');
      } else if (events[i] === 'phase_on') {
        playSound('phase');
        popText('MIRROR', C.SIZE * 2.4, '#fff');
      } else if (events[i] === 'absorb') {
        playSound('absorb');
        burst(playerX(), laneY(state.lane), 'orange', settings.reducedMotion ? 4 : 12);
        popText('BLOCKED', C.SIZE * 2.4, '#fff');
      }
    }
    if (state.status === 'dead') {
      onDeath();
    }
  }

  /* ---------- drawing ---------- */

  function drawBackground(W, H) {
    if (settings.highContrast) {
      ctx.fillStyle = '#000';
    } else {
      var g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, '#0d1226');
      g.addColorStop(1, '#1b2145');
      ctx.fillStyle = g;
    }
    ctx.fillRect(-40, -40, W + 80, H + 80);
  }

  function drawLanes(W, H) {
    var band = H * 0.2;
    var lane;
    for (lane = 0; lane < 2; lane += 1) {
      var cy = laneY(lane);
      var colour = settings.highContrast ? HC[lane === 0 ? 'cyan' : 'orange'] : COLORS[lane === 0 ? 'cyan' : 'orange'];
      ctx.globalAlpha = settings.highContrast ? 0.25 : 0.1;
      ctx.fillStyle = colour;
      ctx.fillRect(0, cy - band / 2, W, band);
      ctx.globalAlpha = 1;
      ctx.strokeStyle = colour;
      ctx.lineWidth = settings.highContrast ? 3 : 1.5;
      ctx.setLineDash(settings.highContrast ? [] : [10, 12]);
      ctx.beginPath();
      ctx.moveTo(0, cy - band / 2);
      ctx.lineTo(W, cy - band / 2);
      ctx.moveTo(0, cy + band / 2);
      ctx.lineTo(W, cy + band / 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  function drawHazard(h) {
    var y = laneY(h.lane);
    var s = C.SIZE / 2;
    var colour = settings.highContrast ? HC[h.lane === 0 ? 'cyan' : 'orange'] : COLORS[h.lane === 0 ? 'cyan' : 'orange'];
    ctx.fillStyle = colour;
    ctx.beginPath();
    if (h.lane === 0) {
      // top lane: spike (triangle pointing toward the player)
      ctx.moveTo(h.x - s, y);
      ctx.lineTo(h.x + s, y - s);
      ctx.lineTo(h.x + s, y + s);
    } else {
      // bottom lane: diamond
      ctx.moveTo(h.x, y - s);
      ctx.lineTo(h.x + s, y);
      ctx.lineTo(h.x, y + s);
      ctx.lineTo(h.x - s, y);
    }
    ctx.closePath();
    ctx.fill();
    if (settings.highContrast) {
      ctx.strokeStyle = '#000';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }

  /* Ghost: a dashed outline (shape, not colour) where the best run's player is. */
  function drawGhost() {
    if (!ghostReplay || !settings.ghost || ghostReplay.s.status !== 'playing') {
      return;
    }
    ctx.save();
    ctx.globalAlpha = settings.highContrast ? 0.6 : 0.3;
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 5]);
    ctx.strokeRect(playerX() - C.SIZE, laneY(ghostReplay.s.lane) - C.SIZE, C.SIZE * 2, C.SIZE * 2);
    ctx.restore();
  }

  /* Mirror phase: a striped band across the top with a word (shape and text, not colour alone). */
  function drawPhaseBand(W) {
    if (!state || state.phase !== 'on') {
      return;
    }
    ctx.save();
    ctx.fillStyle = '#fff';
    ctx.globalAlpha = settings.highContrast ? 0.9 : 0.5;
    var x;
    for (x = 0; x < W; x += 24) {
      ctx.fillRect(x, 0, 12, 8);
    }
    ctx.font = '700 12px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('MIRROR', 8, 22);
    ctx.restore();
  }

  /* Shield: a solid ring around the player (a shape, so it is not colour alone). */
  function drawShield() {
    if (!state || state.shields < 1) {
      return;
    }
    ctx.save();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(playerX(), playerY, C.SIZE + 8, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  function drawPlayer() {
    var x = playerX();
    var y = playerY;
    var lane = state ? state.lane : 0;
    var colour = settings.highContrast ? HC[lane === 0 ? 'cyan' : 'orange'] : COLORS[lane === 0 ? 'cyan' : 'orange'];
    var dying = mode === 'dying';
    ctx.save();
    if (dying) {
      ctx.globalAlpha = Math.max(0.15, 1 - deathT * 3);
    }
    if (!settings.reducedMotion && !settings.highContrast) {
      ctx.shadowColor = colour;
      ctx.shadowBlur = 16;
    }
    ctx.fillStyle = colour;
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 2;
    ctx.beginPath();
    if (lane === 0) {
      ctx.arc(x, y, C.SIZE / 2, 0, Math.PI * 2);   // top lane: round dot
    } else {
      ctx.rect(x - C.SIZE / 2, y - C.SIZE / 2, C.SIZE, C.SIZE); // bottom lane: square
    }
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  function drawPops() {
    var i;
    for (i = 0; i < pops.length; i += 1) {
      var p = pops[i];
      var age = 1 - p.life / (settings.reducedMotion ? 0.35 : 0.6);
      var rise = settings.reducedMotion ? 0 : age * 26;
      ctx.globalAlpha = Math.max(0, 1 - age);
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(p.x, p.y, C.SIZE * 0.9, 0, Math.PI * 2);   // ring: a shape, not colour alone
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.font = '800 16px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(p.text, p.x, p.y - p.rise - rise);
    }
    ctx.globalAlpha = 1;
  }

  function drawParticles() {
    var i;
    for (i = 0; i < particles.length; i += 1) {
      var p = particles[i];
      ctx.globalAlpha = Math.max(0, Math.min(1, p.life / p.max));
      ctx.fillStyle = settings.highContrast ? '#fff' : (p.colour === 'cyan' ? COLORS.cyan : COLORS.orange);
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
    ctx.globalAlpha = 1;
  }

  function render() {
    var W = view.W;
    var H = view.H;
    var sx = 0;
    var sy = 0;
    if (shake > 0 && !settings.reducedMotion && settings.shake) {
      var mag = shake * 14;
      sx = (Math.random() * 2 - 1) * mag;
      sy = (Math.random() * 2 - 1) * mag;
    }
    ctx.save();
    ctx.setTransform(view.scale * view.dpr, 0, 0, view.scale * view.dpr, 0, 0);
    ctx.translate(sx, sy);
    drawBackground(W, H);
    drawLanes(W, H);
    if (state) {
      var i;
      for (i = 0; i < state.hazards.length; i += 1) {
        drawHazard(state.hazards[i]);
      }
      drawGhost();
      drawPlayer();
      drawShield();
      drawPhaseBand(W);
    }
    drawParticles();
    drawPops();
    if (flash > 0) {
      ctx.globalAlpha = flash;
      ctx.fillStyle = '#fff';
      ctx.fillRect(-40, -40, W + 80, H + 80);
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  }

  /* ---------- main loop ---------- */

  function frame(now) {
    if (mode === 'error') {
      return;
    }
    rafId = requestAnimationFrame(frame);
    var dt = (now - lastT) / 1000;
    lastT = now;
    if (!(dt > 0)) {
      dt = 0;
    }
    dt = Math.min(dt, C.MAX_FRAME_SEC);

    if (mode === 'playing') {
      acc += dt;
      while (acc >= C.FIXED_STEP && mode === 'playing') {
        fixedUpdate(C.FIXED_STEP);
        acc -= C.FIXED_STEP;
      }
    } else if (mode === 'dying') {
      deathT += dt;
      if (deathT >= DEATH_OVERLAY_SEC) {
        showGameOver();
      }
    } else if (mode === 'over') {
      overT += dt;
    }

    visualUpdate(dt);
    render();
    updateHud();
  }

  /* ---------- input ---------- */

  function isUi(target) {
    return !!(target && target.closest && target.closest('button,input,label,a'));
  }

  stage.addEventListener('pointerdown', function (e) {
    ensureAudio();
    if (isUi(e.target)) {
      return;
    }
    if (mode === 'playing') {
      e.preventDefault();
      flipNow();
    } else if (mode === 'menu') {
      startRun();
    } else if (mode === 'over') {
      retryIfReady();
    } else if (mode === 'paused') {
      resumeGame();
    }
  });

  window.addEventListener('keydown', function (e) {
    ensureAudio();
    var k = e.key;
    if (k === 'Escape' || k === 'p' || k === 'P') {
      if (mode === 'playing') {
        pauseGame();
      } else if (mode === 'paused') {
        resumeGame();
      } else if (mode === 'settings') {
        closeSettings();
      }
      return;
    }
    var isFlipKey = k === ' ' || k === 'Spacebar' || k === 'ArrowUp' || k === 'ArrowDown' || k === 'Enter';
    if (!isFlipKey) {
      return;
    }
    if (mode === 'playing') {
      e.preventDefault();
      if (!e.repeat) {
        flipNow();
      }
      return;
    }
    if (isUi(e.target)) {
      return;          // a focused button handles its own keys
    }
    if (mode === 'menu' && (k === ' ' || k === 'Spacebar' || k === 'Enter')) {
      e.preventDefault();
      startRun();
    } else if (mode === 'over' && (k === ' ' || k === 'Spacebar' || k === 'Enter')) {
      e.preventDefault();
      retryIfReady();
    }
  });

  window.addEventListener('keyup', function (e) {
    if (mode === 'playing' && (e.key === ' ' || e.key === 'Spacebar')) {
      e.preventDefault();
    }
  });

  function onHide() {
    if (mode === 'playing') {
      pauseGame();
    }
  }
  window.addEventListener('blur', onHide);
  doc.addEventListener('visibilitychange', function () {
    if (doc.visibilityState === 'hidden') {
      onHide();
    }
  });

  window.addEventListener('resize', resize);

  /* ---------- buttons ---------- */

  function on(id, fn) {
    doc.getElementById(id).addEventListener('click', function (e) {
      ensureAudio();
      fn(e);
    });
  }

  on('start-btn', function () {
    startRun(false);
  });
  on('daily-btn', function () {
    startRun(true);
  });
  on('settings-btn', function () {
    settingsReturn = 'menu';
    openSettings();
  });
  on('resume-btn', resumeGame);
  on('restart-btn', function () {
    startRun(dailyRun);
  });
  on('pause-menu-btn', goMenu);
  on('retry-btn', retryIfReady);
  on('over-menu-btn', goMenu);
  on('pause-btn', pauseGame);
  on('reload-btn', function () {
    window.location.reload();
  });
  on('settings-back', closeSettings);

  muteBtn.addEventListener('click', function () {
    ensureAudio();
    settings.sound = !settings.sound;
    saveSettings();
    refreshMuteButton();
  });

  function openSettings() {
    settingsReturn = mode === 'paused' ? 'paused' : 'menu';
    mode = 'settings';
    showScreen('settings');
  }

  function closeSettings() {
    if (settingsReturn === 'paused') {
      mode = 'paused';
      showScreen('pause');
    } else {
      goMenu();
    }
  }

  doc.getElementById('pause-btn').setAttribute('aria-label', 'Pause');
  doc.getElementById('set-sound').addEventListener('change', function (e) {
    settings.sound = e.target.checked;
    saveSettings();
    refreshMuteButton();
  });
  doc.getElementById('set-motion').addEventListener('change', function (e) {
    settings.reducedMotion = e.target.checked;
    saveSettings();
  });
  doc.getElementById('set-shake').addEventListener('change', function (e) {
    settings.shake = e.target.checked;
    saveSettings();
  });
  doc.getElementById('set-ghost').addEventListener('change', function (e) {
    settings.ghost = e.target.checked;
    saveSettings();
  });
  doc.getElementById('set-fx').addEventListener('change', function (e) {
    settings.fx = e.target.checked;
    saveSettings();
  });
  doc.getElementById('set-contrast').addEventListener('change', function (e) {
    settings.highContrast = e.target.checked;
    saveSettings();
    applySettingsUI();
  });

  /* ---------- error screen (no raw error text is shown) ---------- */

  var errorShown = false;
  function showError() {
    if (errorShown) {
      return;
    }
    errorShown = true;
    mode = 'error';
    PF.gameplayStop();
    showScreen('error');
  }
  window.addEventListener('error', showError);
  window.addEventListener('unhandledrejection', showError);

  /* ---------- boot ---------- */

  applySettingsUI();
  resize();
  goMenu();
  lastT = performance.now();
  rafId = requestAnimationFrame(frame);
}());
