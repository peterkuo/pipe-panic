'use strict';

(() => {
  const Engine = globalThis.PipePanicEngine;
  const AudioFx = globalThis.PipePanicAudio;
  const el = id => document.getElementById(id);

  const STORAGE = {
    lang: 'pipe-panic.language',
    theme: 'pipe-panic.theme',
    muted: 'pipe-panic.muted',
    bestEndless: 'pipe-panic.best.endless',
    bestDailyPrefix: 'pipe-panic.best.daily.',
    recent: 'pipe-panic.recent'
  };

  const language = el('language');
  const dialog = document.querySelector('dialog');
  const toast = el('toast');
  let toastTimer = 0;

  function showToast(message, durationMs = 1800) {
    if (!toast) return;
    clearTimeout(toastTimer);
    toast.textContent = String(message ?? '');
    if (typeof toast.showPopover === 'function') {
      try { if (toast.matches(':popover-open')) toast.hidePopover(); } catch {}
      try { toast.showPopover(); } catch {}
    }
    toast.classList.add('show');
    toastTimer = setTimeout(() => {
      toast.classList.remove('show');
      if (typeof toast.hidePopover === 'function') {
        try { if (toast.matches(':popover-open')) toast.hidePopover(); } catch {}
      }
    }, durationMs);
  }

  let choice = matchLanguage(new URLSearchParams(location.search).get('lang'));
  try { choice ||= matchLanguage(localStorage.getItem(STORAGE.lang)); } catch {}
  el('version').textContent = RELEASE;
  language.add(new Option('', 'auto'));
  for (const [code, text] of Object.entries(messages)) {
    language.add(new Option(text.name, code));
  }

  function currentT() {
    const code = choice || detectLanguage(navigator.languages, navigator.language);
    return { code, t: messages[code] || messages.en };
  }
  function readStore(key, fallback = '') {
    try { const v = localStorage.getItem(key); return v === null ? fallback : v; } catch { return fallback; }
  }
  function writeStore(key, val) { try { localStorage.setItem(key, String(val)); } catch {} }

  let theme = readStore(STORAGE.theme, 'geo') === 'lcd' ? 'lcd' : 'geo';
  let muted = readStore(STORAGE.muted, '0') === '1';
  AudioFx.setMuted(muted);

  function getBest(mode, seed) {
    const key = mode === 'daily' ? STORAGE.bestDailyPrefix + seed : STORAGE.bestEndless;
    return parseInt(readStore(key, '0'), 10) || 0;
  }
  function saveBest(mode, seed, score) {
    if (score > getBest(mode, seed)) {
      const key = mode === 'daily' ? STORAGE.bestDailyPrefix + seed : STORAGE.bestEndless;
      writeStore(key, score);
      return true;
    }
    return false;
  }
  function getRecentRuns() {
    try { const arr = JSON.parse(readStore(STORAGE.recent, '[]')); return Array.isArray(arr) ? arr.slice(0, 5) : []; } catch { return []; }
  }
  function logRun(entry) {
    const list = getRecentRuns();
    list.unshift(entry);
    try { localStorage.setItem(STORAGE.recent, JSON.stringify(list.slice(0, 5))); } catch {}
  }

  const urlParams = new URLSearchParams(location.search);
  const rawMode = urlParams.get('mode');
  const paramMode = rawMode === 'daily' ? 'daily' : (rawMode === 'endless' ? 'endless' : '');
  const paramSeed = urlParams.get('seed') || '';
  const paramTarget = Math.max(0, parseInt(urlParams.get('target') || '0', 10) || 0);
  const initialMode = paramMode || (paramSeed ? 'daily' : 'endless');
  const urlChallenge = { mode: initialMode, seed: paramSeed, target: paramTarget };

  let state = Engine.createInitialState({
    mode: initialMode,
    seed: paramSeed || undefined,
    targetScore: paramTarget
  });
  let isNewBest = false;

  globalThis.webAppCanReload = () => state.status === 'idle' || state.status === 'gameover';

  function applyTheme() {
    document.body.dataset.theme = theme;
    el('themeToggle').textContent = theme === 'lcd' ? 'LCD' : 'GEO';
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.setAttribute('content', theme === 'lcd' ? '#d9dfc9' : '#f5f3ec');
  }
  function applyMuteUI() {
    el('muteBtn').setAttribute('aria-pressed', String(muted));
    el('iconSoundOn').hidden = muted;
    el('iconSoundOff').hidden = !muted;
  }

  function renderRecentRuns() {
    const { t } = currentT();
    const listEl = el('recentList');
    const emptyEl = el('recentEmpty');
    const runs = getRecentRuns();
    listEl.textContent = '';
    emptyEl.hidden = runs.length > 0;
    for (const r of runs) {
      const li = document.createElement('li');
      const left = document.createElement('span');
      left.className = 'recent-tag';
      left.textContent = r.mode === 'daily' ? t.daily : t.endless;
      const right = document.createElement('strong');
      right.className = 'num';
      right.dir = 'ltr';
      right.textContent = String(r.score);
      li.append(left, right);
      listEl.append(li);
    }
  }

  function syncUI() {
    const { t } = currentT();
    const best = Math.max(state.score, getBest(state.mode, state.seed));
    const pipesText = `${state.pipesFilled}/${state.targetPipes}`;

    el('scoreVal').textContent = String(state.score);
    el('bestVal').textContent = String(best);
    el('pipesVal').textContent = pipesText;
    el('timerVal').textContent = state.delayTimer > 0 ? `${state.delayTimer.toFixed(1)}s` : (state.fastFlow ? '×4' : 'ON');

    el('mStageVal').textContent = String(state.stage);
    el('mPipesVal').textContent = pipesText;
    el('mScoreVal').textContent = String(state.score);

    el('modeEndless').classList.toggle('active', state.mode === 'endless');
    el('modeEndless').setAttribute('aria-pressed', String(state.mode === 'endless'));
    el('modeDaily').classList.toggle('active', state.mode === 'daily');
    el('modeDaily').setAttribute('aria-pressed', String(state.mode === 'daily'));
    el('idleModeTag').textContent = state.mode === 'daily' ? `${t.daily} · ${state.seed}` : t.endless;
    el('seedTag').textContent = state.seed;

    el('fastBtn').classList.toggle('active', state.fastFlow);
    el('fastBtn').setAttribute('aria-pressed', String(state.fastFlow));
    el('fastBtn').disabled = state.status !== 'playing';

    const banner = el('challengeBanner');
    if (state.targetScore > 0) {
      banner.hidden = false;
      el('challengeTargetVal').textContent = String(state.targetScore);
    } else {
      banner.hidden = true;
    }

    const pauseDisabled = state.status === 'idle' || state.status === 'gameover' || state.status === 'countdown' || state.status === 'stageclear';
    el('pauseBtn').disabled = pauseDisabled;
    el('pauseBtn').textContent = state.status === 'paused' ? t.resume : t.pause;
    el('mPauseBtn').disabled = pauseDisabled;

    el('stageOverlay').hidden = state.status === 'playing';
    el('panelIdle').hidden = state.status !== 'idle';
    el('panelPaused').hidden = state.status !== 'paused';
    el('panelCountdown').hidden = state.status !== 'countdown';
    el('panelStageClear').hidden = state.status !== 'stageclear';
    el('panelGameOver').hidden = state.status !== 'gameover';

    if (state.status === 'countdown') {
      el('countdownVal').textContent = String(Math.max(1, Math.ceil(state.countdown / 0.45)));
    }
    if (state.status === 'stageclear') {
      el('clearStageTitle').textContent = `${t.stage || 'Stage'} ${state.stage}`;
      el('clearScoreVal').textContent = String(state.score);
    }
    if (state.status === 'gameover') {
      el('newBestBadge').hidden = !isNewBest;
      el('finalScoreVal').textContent = String(state.score);
      const out = el('targetOutcome');
      if (state.targetScore > 0) {
        out.hidden = false;
        out.textContent = state.score >= state.targetScore ? (t.targetBeaten || 'Target beaten!') : (t.targetMissed || 'Below target — try again');
      } else {
        out.hidden = true;
      }
    }
  }

  function translate() {
    const { code, t } = currentT();
    document.documentElement.lang = code;
    document.documentElement.dir = code === 'ar' ? 'rtl' : 'ltr';
    document.title = t.appTitle || 'Pipe Panic';
    language.options[0].textContent = t.auto;
    language.value = choice || 'auto';
    for (const id of ['language', 'help', 'close']) {
      if (el(id) && t[id]) el(id).setAttribute('aria-label', t[id]);
    }
    for (const node of document.querySelectorAll('[data-text]')) {
      const key = node.dataset.text;
      if (t[key] !== undefined) node.textContent = t[key];
    }
    const moreApps = el('moreApps');
    if (moreApps) moreApps.setAttribute('aria-label', t.moreAppsAria);
    const fb = el('feedback');
    if (fb) {
      const ver = typeof RELEASE === 'string' ? RELEASE : '';
      const params = new URLSearchParams({ app: 'pipe-panic', v: ver, lang: code });
      fb.setAttribute('href', 'https://peterkuo.github.io/webApps/feedback/?' + params.toString());
    }
    renderRecentRuns();
    syncUI();
  }

  language.onchange = () => {
    choice = matchLanguage(language.value);
    try {
      if (choice) localStorage.setItem(STORAGE.lang, choice);
      else localStorage.removeItem(STORAGE.lang);
    } catch {}
    if (location.protocol !== 'file:') {
      const url = new URL(location.href);
      url.searchParams.delete('lang');
      history.replaceState(null, '', url);
    }
    translate();
  };
  window.addEventListener('languagechange', () => { if (!choice) translate(); });

  function handleStart(modeOverride = null) {
    const mode = modeOverride || state.mode;
    const useChallenge = mode === urlChallenge.mode && (urlChallenge.seed || urlChallenge.target > 0);
    const seed = useChallenge && urlChallenge.seed
      ? urlChallenge.seed
      : (mode === 'daily' ? Engine.todaySeed() : undefined);
    const targetScore = useChallenge ? urlChallenge.target : 0;
    isNewBest = false;
    state = Engine.startRun(state, { mode, seed, targetScore });
    syncUI();
  }

  function handleModeSwitch(newMode) {
    const useChallenge = newMode === urlChallenge.mode && (urlChallenge.seed || urlChallenge.target > 0);
    const seed = useChallenge && urlChallenge.seed
      ? urlChallenge.seed
      : (newMode === 'daily' ? Engine.todaySeed() : undefined);
    const targetScore = useChallenge ? urlChallenge.target : 0;
    isNewBest = false;
    state = Engine.createInitialState({ mode: newMode, seed, targetScore });
    syncUI();
  }

  function handlePauseToggle() {
    if (state.status === 'playing') { Engine.pauseGame(state); syncUI(); }
    else if (state.status === 'paused') { Engine.resumeGame(state, true); AudioFx.countdown(3); syncUI(); }
  }

  function onGameOver() {
    isNewBest = saveBest(state.mode, state.seed, state.score);
    logRun({ mode: state.mode, score: state.score, seed: state.seed });
    renderRecentRuns();
    syncUI();
  }

  async function handleShare() {
    const { t } = currentT();
    const displayScore = state.score > 0 ? state.score : getBest(state.mode, state.seed);
    let url = '';
    if (/^https?:$/.test(location.protocol)) {
      const u = new URL(location.origin + location.pathname);
      u.searchParams.set('mode', state.mode);
      u.searchParams.set('seed', state.seed);
      if (displayScore > 0) u.searchParams.set('target', String(displayScore));
      url = u.toString();
    }
    const title = t.appTitle || 'Pipe Panic';
    const text = `${title} (${state.mode === 'daily' ? t.daily : t.endless}) — ${displayScore}`;
    const summary = url ? `${text}\n${url}` : text;
    if (typeof navigator.share === 'function') {
      try { await navigator.share(url ? { title, text, url } : { title, text }); return; } catch (err) { if (err?.name === 'AbortError') return; }
    }
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      try { await navigator.clipboard.writeText(summary); showToast(t.shareCopied); return; } catch {}
    }
    try {
      const area = document.createElement('textarea');
      area.value = summary;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.append(area);
      area.select();
      const ok = document.execCommand('copy');
      area.remove();
      showToast(ok ? t.shareCopied : t.shareFailed);
    } catch { showToast(t.shareFailed); }
  }

  const canvas = el('board');
  const ctx = canvas.getContext('2d');
  const qCanvas = el('queueCanvas');
  const qCtx = qCanvas.getContext('2d');

  canvas.addEventListener('click', e => {
    if (state.status !== 'playing') return;
    const rect = canvas.getBoundingClientRect();
    const c = Math.floor(((e.clientX - rect.left) / rect.width) * Engine.COLS);
    const r = Math.floor(((e.clientY - rect.top) / rect.height) * Engine.ROWS);
    if (Engine.placePipe(state, r, c)) {
      AudioFx.place();
      syncUI();
    }
  });

  el('help').onclick = () => { if (state.status === 'playing') { Engine.pauseGame(state); syncUI(); } dialog.showModal(); };
  el('themeToggle').onclick = () => { theme = theme === 'geo' ? 'lcd' : 'geo'; writeStore(STORAGE.theme, theme); applyTheme(); };
  el('muteBtn').onclick = () => { muted = !muted; AudioFx.setMuted(muted); writeStore(STORAGE.muted, muted ? '1' : '0'); applyMuteUI(); };
  el('startBtn').onclick = () => handleStart();
  el('retryBtn').onclick = () => handleStart();
  el('nextStageBtn').onclick = () => { if (Engine.nextStage(state)) syncUI(); };
  el('resumeBtn').onclick = () => handlePauseToggle();
  el('overlayRestartBtn').onclick = () => handleStart();
  el('pauseBtn').onclick = () => handlePauseToggle();
  el('mPauseBtn').onclick = () => handlePauseToggle();
  el('restartBtn').onclick = () => handleStart();
  el('fastBtn').onclick = () => { if (Engine.toggleFastFlow(state)) syncUI(); };
  el('modeEndless').onclick = () => handleModeSwitch('endless');
  el('modeDaily').onclick = () => handleModeSwitch('daily');
  el('share').onclick = () => handleShare();
  el('overlayShareBtn').onclick = () => handleShare();

  window.addEventListener('keydown', e => {
    if (dialog.open) return;
    if (e.target && ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName)) return;
    if (e.key === 'f' || e.key === 'F') { if (Engine.toggleFastFlow(state)) syncUI(); }
    else if (e.key === ' ' || e.key === 'Enter') {
      if (state.status === 'idle' || state.status === 'gameover') { e.preventDefault(); handleStart(); }
      else if (state.status === 'stageclear') { e.preventDefault(); if (Engine.nextStage(state)) syncUI(); }
    } else if (e.key === 'p' || e.key === 'P' || e.key === 'Escape') {
      if (state.status === 'playing' || state.status === 'paused') { e.preventDefault(); handlePauseToggle(); }
    } else if (e.key === 'm' || e.key === 'M') { el('muteBtn').click(); }
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && state.status === 'playing') { Engine.pauseGame(state); syncUI(); }
  });
  window.addEventListener('blur', () => {
    if (state.status === 'playing') { Engine.pauseGame(state); syncUI(); }
  });

  function getPalette() {
    if (theme === 'lcd') {
      return { bg: '#b4c096', cell: '#a6b388', pipe: '#43503d', pipeInner: '#b4c096', flow: '#1e271b', start: '#1e271b', hi: '#1e271b' };
    }
    return { bg: '#1c2023', cell: '#242a2e', pipe: '#7e8983', pipeInner: '#1c2023', flow: '#49a078', start: '#d99b26', hi: '#f5f3ec' };
  }

  function drawPipeShape(g, x, y, sz, type, color, thickness) {
    const cx = x + sz / 2;
    const cy = y + sz / 2;
    g.strokeStyle = color;
    g.lineWidth = thickness;
    g.lineCap = 'butt';
    const seg = (x1, y1, x2, y2) => { g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); };
    if (type === 'H') seg(x, cy, x + sz, cy);
    else if (type === 'V') seg(cx, y, cx, y + sz);
    else if (type === 'X') { seg(x, cy, x + sz, cy); seg(cx, y, cx, y + sz); }
    else if (type === 'NE') { seg(cx, y, cx, cy); seg(cx, cy, x + sz, cy); }
    else if (type === 'NW') { seg(cx, y, cx, cy); seg(cx, cy, x, cy); }
    else if (type === 'SE') { seg(cx, y + sz, cx, cy); seg(cx, cy, x + sz, cy); }
    else if (type === 'SW') { seg(cx, y + sz, cx, cy); seg(cx, cy, x, cy); }
    // Smooth corner joint
    if (type && type !== 'H' && type !== 'V') {
      g.fillStyle = color;
      g.fillRect(cx - thickness / 2, cy - thickness / 2, thickness, thickness);
    }
  }

  function dirPoint(x, y, sz, dir) {
    const cx = x + sz / 2, cy = y + sz / 2;
    if (dir === 0) return [cx, y];
    if (dir === 1) return [x + sz, cy];
    if (dir === 2) return [cx, y + sz];
    return [x, cy];
  }

  function drawPartialFlow(g, x, y, sz, enterDir, exitDir, prog, color, thickness) {
    if (prog <= 0) return;
    const cx = x + sz / 2, cy = y + sz / 2;
    const [sx, sy] = dirPoint(x, y, sz, enterDir);
    const [ex, ey] = dirPoint(x, y, sz, exitDir);
    g.strokeStyle = color;
    g.lineWidth = thickness;
    g.lineCap = 'butt';
    const p1 = Math.min(1, prog * 2);
    g.beginPath();
    g.moveTo(sx, sy);
    g.lineTo(sx + (cx - sx) * p1, sy + (cy - sy) * p1);
    g.stroke();
    if (prog > 0.5) {
      const p2 = Math.min(1, (prog - 0.5) * 2);
      g.fillStyle = color;
      g.fillRect(cx - thickness / 2, cy - thickness / 2, thickness, thickness);
      g.beginPath();
      g.moveTo(cx, cy);
      g.lineTo(cx + (ex - cx) * p2, cy + (ey - cy) * p2);
      g.stroke();
    }
  }

  function render() {
    const pal = getPalette();
    const sz = canvas.width / Engine.COLS;
    ctx.fillStyle = pal.bg;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    for (let r = 0; r < Engine.ROWS; r++) {
      for (let c = 0; c < Engine.COLS; c++) {
        const cell = state.grid[r * Engine.COLS + c];
        const x = c * sz;
        const y = r * sz;
        ctx.fillStyle = pal.cell;
        ctx.fillRect(x + 2, y + 2, sz - 4, sz - 4);

        if (cell.isStart) {
          ctx.fillStyle = pal.start;
          ctx.fillRect(x + 8, y + 8, sz - 16, sz - 16);
          const cx = x + sz / 2, cy = y + sz / 2;
          const [ex, ey] = dirPoint(x, y, sz, cell.exitDir);
          ctx.strokeStyle = pal.start;
          ctx.lineWidth = sz * 0.28;
          ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(ex, ey); ctx.stroke();
          if (cell.fill > 0) {
            const p = Math.min(1, cell.fill);
            ctx.strokeStyle = pal.flow;
            ctx.lineWidth = sz * 0.18;
            ctx.beginPath();
            ctx.moveTo(cx, cy);
            ctx.lineTo(cx + (ex - cx) * p, cy + (ey - cy) * p);
            ctx.stroke();
          }
        } else if (cell.type) {
          drawPipeShape(ctx, x, y, sz, cell.type, pal.pipe, sz * 0.34);
          drawPipeShape(ctx, x, y, sz, cell.type, pal.pipeInner, sz * 0.16);
          if (cell.type === 'X') {
            if (cell.fillH > 0) {
              const hEnter = (state.flowR === r && state.flowC === c && (state.flowEnter === 1 || state.flowEnter === 3)) ? state.flowEnter : 3;
              const hExit = hEnter === 3 ? 1 : 3;
              drawPartialFlow(ctx, x, y, sz, hEnter, hExit, cell.fillH, pal.flow, sz * 0.18);
            }
            if (cell.fillV > 0) {
              const vEnter = (state.flowR === r && state.flowC === c && (state.flowEnter === 0 || state.flowEnter === 2)) ? state.flowEnter : 0;
              const vExit = vEnter === 0 ? 2 : 0;
              drawPartialFlow(ctx, x, y, sz, vEnter, vExit, cell.fillV, pal.flow, sz * 0.18);
            }
          } else if (cell.fill > 0 && cell.enterDir >= 0 && cell.exitDir >= 0) {
            drawPartialFlow(ctx, x, y, sz, cell.enterDir, cell.exitDir, cell.fill, pal.flow, sz * 0.18);
          }
        }
      }
    }

    // Queue preview canvas (5 items, leftmost highlighted as active)
    qCtx.fillStyle = pal.bg;
    qCtx.fillRect(0, 0, qCanvas.width, qCanvas.height);
    const qsz = qCanvas.width / 5;
    for (let i = 0; i < state.queue.length; i++) {
      const qx = i * qsz;
      qCtx.fillStyle = pal.cell;
      qCtx.fillRect(qx + 2, 2, qsz - 4, qCanvas.height - 4);
      drawPipeShape(qCtx, qx + 2, 2, qsz - 4, state.queue[i], i === 0 ? pal.flow : pal.pipe, 10);
      if (i === 0) {
        qCtx.strokeStyle = pal.hi;
        qCtx.lineWidth = 2;
        qCtx.strokeRect(qx + 2, 2, qsz - 4, qCanvas.height - 4);
      }
    }
  }

  let lastTime = performance.now();
  let accumulator = 0;
  let lastUiSync = 0;

  function frame(now) {
    const rawDt = Math.min(0.1, Math.max(0, (now - lastTime) / 1000));
    lastTime = now;
    accumulator += rawDt;

    let changed = false;
    while (accumulator >= Engine.FIXED_DT) {
      const prevStatus = state.status;
      Engine.stepFixed(state, Engine.FIXED_DT);
      accumulator -= Engine.FIXED_DT;
      for (const ev of state.events) {
        if (ev.type === 'flow') { AudioFx.flow(); changed = true; }
        else if (ev.type === 'cross') { AudioFx.cross(); changed = true; }
        else if (ev.type === 'stageclear') { AudioFx.stageClear(); changed = true; }
        else if (ev.type === 'countdown') AudioFx.countdown(ev.beat);
        else if (ev.type === 'gameover') { AudioFx.spill(); onGameOver(); changed = true; }
      }
      if (state.status !== prevStatus) changed = true;
    }

    render();
    if (changed || (state.status === 'playing' && now - lastUiSync >= 90) || state.status === 'countdown') {
      syncUI();
      lastUiSync = now;
    }
    requestAnimationFrame(frame);
  }

  applyTheme();
  applyMuteUI();
  translate();
  requestAnimationFrame(frame);
})();

;(function () {
  const fsBtn = document.getElementById('fullscreenBtn');
  const fsExitBtn = document.getElementById('fsExitBtn');
  const fsTarget = document.querySelector('.play-col, .stage-col, main');
  if (!fsBtn || !fsTarget) return;
  if (!document.fullscreenEnabled) {
    fsBtn.hidden = true;
    return;
  }
  function toggleFs() {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(function () {});
    } else {
      fsTarget.requestFullscreen().catch(function () {});
    }
  }
  function syncFs() {
    const isFs = !!document.fullscreenElement;
    if (fsExitBtn) fsExitBtn.hidden = !isFs;
  }
  fsBtn.addEventListener('click', toggleFs);
  if (fsExitBtn) fsExitBtn.addEventListener('click', toggleFs);
  document.addEventListener('fullscreenchange', syncFs);
  document.addEventListener('keydown', function (e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    if (document.querySelector('dialog[open]')) return;
    if (e.key && e.key.toLowerCase() === 'f') {
      e.preventDefault();
      toggleFs();
    }
  });
})();

;(() => {
  const b = typeof document !== 'undefined' && document.getElementById('helpShareApp');
  if (!b || b.dataset.boundShareApp) return;
  b.dataset.boundShareApp = '1';
  b.addEventListener('click', async () => {
    const u = (location.protocol === 'http:' || location.protocol === 'https:') ? (location.origin + location.pathname) : location.href;
    const title = document.title || '';
    try {
      if (navigator.share) { await navigator.share({ title, url: u }); return; }
    } catch (e) { if (e && e.name === 'AbortError') return; }
    try { await navigator.clipboard.writeText(u); } catch { const ta = document.createElement('textarea'); ta.value = u; ta.setAttribute('readonly',''); ta.style.cssText = 'position:fixed;opacity:0'; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); } catch {} document.body.removeChild(ta); }
  });
})();

/* Retro Encyclopedia Fullscreen Max-Fill Fit v2 */
;(function () {
  function fitFsCanvas() {
    const fsEl = document.fullscreenElement;
    const all = document.querySelectorAll('canvas:not(#contactSheet)');
    if (!fsEl) {
      all.forEach(function (cv) {
        cv.style.removeProperty('width');
        cv.style.removeProperty('height');
      });
      return;
    }
    const cv = fsEl.querySelector('canvas:not(#contactSheet)');
    if (!cv) return;
    const wrap = cv.parentElement || fsEl;
    const availW = Math.max(100, wrap.clientWidth);
    const availH = Math.max(100, wrap.clientHeight);
    const cw = cv.width || 480;
    const ch = cv.height || 320;
    const scale = Math.min(availW / cw, availH / ch);
    cv.style.setProperty('width', Math.floor(cw * scale) + 'px', 'important');
    cv.style.setProperty('height', Math.floor(ch * scale) + 'px', 'important');
  }
  function scheduleFit() {
    fitFsCanvas();
    requestAnimationFrame(fitFsCanvas);
    setTimeout(fitFsCanvas, 120);
  }
  document.addEventListener('fullscreenchange', scheduleFit);
  window.addEventListener('resize', function () {
    if (document.fullscreenElement) fitFsCanvas();
  });
})();
