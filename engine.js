'use strict';

(function (root) {
  const FIXED_DT = 1 / 60;
  const ROWS = 7;
  const COLS = 7;
  // Directions: 0=N, 1=E, 2=S, 3=W
  const DR = [-1, 0, 1, 0];
  const DC = [0, 1, 0, -1];
  const OPP = [2, 3, 0, 1];

  // Pipe types:
  // 'H' (E-W), 'V' (N-S), 'NE' (N-E), 'NW' (N-W), 'SE' (S-E), 'SW' (S-W), 'X' (Cross: N-S & E-W)
  const PIPE_TYPES = ['H', 'V', 'NE', 'NW', 'SE', 'SW', 'X'];
  const CONNECT = {
    H: { 1: 3, 3: 1 },
    V: { 0: 2, 2: 0 },
    NE: { 0: 1, 1: 0 },
    NW: { 0: 3, 3: 0 },
    SE: { 2: 1, 1: 2 },
    SW: { 2: 3, 3: 2 },
    X: { 0: 2, 2: 0, 1: 3, 3: 1 }
  };

  function hashSeed(str) {
    let h = 2166136261 >>> 0;
    const s = String(str ?? 'pipe-panic');
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return h || 1;
  }

  function createRng(seedValue) {
    let a = typeof seedValue === 'number' ? (seedValue >>> 0) || 1 : hashSeed(seedValue);
    return function next() {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function todaySeed(date = new Date()) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function nextPipe(rng) {
    const r = rng();
    if (r < 0.14) return 'X';
    return PIPE_TYPES[Math.floor(rng() * 6)];
  }

  function createCell() {
    return { type: null, locked: false, fillH: 0, fillV: 0, fill: 0, usedCount: 0, enterDir: -1, exitDir: -1, isStart: false };
  }

  function setupStage(state, stage) {
    const rng = state._rng;
    state.stage = stage;
    state.targetPipes = 10 + (stage - 1) * 3;
    state.pipesFilled = 0;
    state.fastFlow = false;
    state.delayTimer = Math.max(4.5, 8.5 - (stage - 1) * 0.5);
    state.flowSpeed = 0.42 + Math.min(0.45, (stage - 1) * 0.055); // tiles/sec

    state.grid = Array.from({ length: ROWS * COLS }, createCell);

    // Pick start cell away from edges so player always has room
    const sr = 1 + Math.floor(rng() * (ROWS - 2));
    const sc = 1 + Math.floor(rng() * (COLS - 2));
    const sdir = Math.floor(rng() * 4);
    state.startR = sr;
    state.startC = sc;
    state.startDir = sdir;
    const startCell = state.grid[sr * COLS + sc];
    startCell.isStart = true;
    startCell.locked = true;
    startCell.exitDir = sdir;
    startCell.fill = 0;

    state.flowR = sr;
    state.flowC = sc;
    state.flowEnter = OPP[sdir];
    state.flowExit = sdir;
    state.flowProg = 0;

    state.queue = [];
    for (let i = 0; i < 5; i++) state.queue.push(nextPipe(rng));
  }

  function createInitialState(options = {}) {
    const mode = options.mode === 'daily' ? 'daily' : 'endless';
    const seed = options.seed ? String(options.seed) : (mode === 'daily' ? todaySeed() : `P${Math.floor(Math.random() * 1e9).toString(36)}`);
    const state = {
      status: 'idle', // 'idle' | 'playing' | 'paused' | 'countdown' | 'stageclear' | 'gameover'
      mode,
      seed,
      targetScore: Number(options.targetScore) > 0 ? Math.floor(Number(options.targetScore)) : 0,
      score: 0,
      stage: 1,
      targetPipes: 10,
      pipesFilled: 0,
      fastFlow: false,
      delayTimer: 8.5,
      flowSpeed: 0.42,
      countdown: 0,
      grid: [],
      queue: [],
      startR: 3,
      startC: 3,
      startDir: 1,
      flowR: 3,
      flowC: 3,
      flowEnter: 3,
      flowExit: 1,
      flowProg: 0,
      events: [],
      _rng: createRng(seed)
    };
    setupStage(state, 1);
    return state;
  }

  function startRun(state, options = {}) {
    const mode = options.mode || state.mode || 'endless';
    const seed = options.seed
      ? String(options.seed)
      : (mode === 'daily' ? todaySeed() : `P${Math.floor(Math.random() * 1e9).toString(36)}`);
    const next = createInitialState({
      mode,
      seed,
      targetScore: options.targetScore !== undefined ? options.targetScore : state.targetScore
    });
    next.status = 'playing';
    return next;
  }

  function nextStage(state) {
    if (state.status !== 'stageclear') return false;
    setupStage(state, state.stage + 1);
    state.status = 'playing';
    return true;
  }

  function pauseGame(state) {
    if (state.status !== 'playing') return false;
    state.status = 'paused';
    return true;
  }

  function resumeGame(state, withCountdown = true) {
    if (state.status !== 'paused') return false;
    if (withCountdown) {
      state.status = 'countdown';
      state.countdown = 1.35;
    } else {
      state.status = 'playing';
    }
    return true;
  }

  function placePipe(state, r, c) {
    if (state.status !== 'playing') return false;
    if (r < 0 || r >= ROWS || c < 0 || c >= COLS) return false;
    const cell = state.grid[r * COLS + c];
    if (cell.locked || cell.isStart) return false;
    const replacing = cell.type !== null;
    cell.type = state.queue.shift();
    state.queue.push(nextPipe(state._rng));
    if (replacing) state.score = Math.max(0, state.score - 20);
    state.events.push({ type: 'place', replacing });
    return true;
  }

  function toggleFastFlow(state) {
    if (state.status !== 'playing') return false;
    state.fastFlow = !state.fastFlow;
    if (state.fastFlow && state.delayTimer > 0) state.delayTimer = 0;
    return true;
  }

  function stepFixed(state, dt = FIXED_DT) {
    state.events = [];
    if (state.status !== 'playing' && state.status !== 'countdown') return state;

    if (state.status === 'countdown') {
      const prevBeat = Math.ceil(state.countdown / 0.45);
      state.countdown = Math.max(0, state.countdown - dt);
      const nextBeat = Math.ceil(state.countdown / 0.45);
      if (state.countdown <= 0) state.status = 'playing';
      else if (nextBeat < prevBeat) state.events.push({ type: 'countdown', beat: nextBeat });
      return state;
    }

    if (state.delayTimer > 0) {
      state.delayTimer = Math.max(0, state.delayTimer - dt);
      return state;
    }

    const mult = state.fastFlow ? 4.2 : 1;
    state.flowProg += state.flowSpeed * mult * dt;

    const curCell = state.grid[state.flowR * COLS + state.flowC];
    if (curCell.isStart) {
      curCell.fill = Math.min(1, state.flowProg);
    } else if (curCell.type === 'X') {
      const isHoriz = state.flowEnter === 1 || state.flowEnter === 3;
      if (isHoriz) curCell.fillH = Math.min(1, state.flowProg);
      else curCell.fillV = Math.min(1, state.flowProg);
    } else {
      curCell.fill = Math.min(1, state.flowProg);
    }

    while (state.flowProg >= 1) {
      state.flowProg -= 1;
      const nr = state.flowR + DR[state.flowExit];
      const nc = state.flowC + DC[state.flowExit];
      if (nr < 0 || nr >= ROWS || nc < 0 || nc >= COLS) {
        finishFlow(state);
        return state;
      }
      const nextCell = state.grid[nr * COLS + nc];
      const enterDir = OPP[state.flowExit];
      const map = nextCell.type ? CONNECT[nextCell.type] : null;
      if (!map || map[enterDir] === undefined) {
        finishFlow(state);
        return state;
      }
      // Prevent re-entering already used axis
      if (nextCell.type === 'X') {
        const isHoriz = enterDir === 1 || enterDir === 3;
        if ((isHoriz && nextCell.fillH >= 1) || (!isHoriz && nextCell.fillV >= 1)) {
          finishFlow(state);
          return state;
        }
      } else if (nextCell.locked) {
        finishFlow(state);
        return state;
      }

      nextCell.locked = true;
      nextCell.enterDir = enterDir;
      nextCell.exitDir = map[enterDir];
      nextCell.usedCount += 1;
      state.flowR = nr;
      state.flowC = nc;
      state.flowEnter = enterDir;
      state.flowExit = map[enterDir];
      state.pipesFilled += 1;

      const isCrossBonus = nextCell.type === 'X' && nextCell.usedCount === 2;
      const pts = (isCrossBonus ? 250 : 100) * (state.fastFlow ? 2 : 1);
      state.score += pts;
      state.events.push({ type: isCrossBonus ? 'cross' : 'flow', pts });
    }
    return state;
  }

  function finishFlow(state) {
    if (state.pipesFilled >= state.targetPipes) {
      state.score += 300;
      state.status = 'stageclear';
      state.events.push({ type: 'stageclear', stage: state.stage });
    } else {
      state.status = 'gameover';
      state.events.push({ type: 'gameover', score: state.score });
    }
  }

  const api = {
    FIXED_DT,
    ROWS,
    COLS,
    PIPE_TYPES,
    CONNECT,
    hashSeed,
    todaySeed,
    createInitialState,
    startRun,
    nextStage,
    pauseGame,
    resumeGame,
    placePipe,
    toggleFastFlow,
    stepFixed
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.PipePanicEngine = api;
})(typeof globalThis !== 'undefined' ? globalThis : window);
