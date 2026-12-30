import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Engine = require('../engine.js');

test('daily seed generates identical start cell, exit direction, and pipe queue', () => {
  const a = Engine.startRun(Engine.createInitialState({ mode: 'daily', seed: '2026-12-31' }), { mode: 'daily', seed: '2026-12-31' });
  const b = Engine.startRun(Engine.createInitialState({ mode: 'daily', seed: '2026-12-31' }), { mode: 'daily', seed: '2026-12-31' });
  assert.equal(a.startR, b.startR);
  assert.equal(a.startC, b.startC);
  assert.equal(a.startDir, b.startDir);
  assert.deepEqual(a.queue, b.queue);
});

test('placing pipes, flowing into matching pipe, fast-flow doubling, and spill gameover', () => {
  const s = Engine.startRun(Engine.createInitialState({ mode: 'endless', seed: 'pipe-unit' }), { mode: 'endless', seed: 'pipe-unit' });
  // Place a cross pipe right in front of start nozzle so any direction connects
  const dr = [-1, 0, 1, 0][s.startDir];
  const dc = [0, 1, 0, -1][s.startDir];
  const nr = s.startR + dr;
  const nc = s.startC + dc;
  s.queue[0] = 'X';
  assert.equal(Engine.placePipe(s, nr, nc), true);
  assert.equal(s.grid[nr * Engine.COLS + nc].type, 'X');

  // Enable fast flow (skips delay timer) and step until liquid enters the cross pipe
  Engine.toggleFastFlow(s);
  assert.equal(s.delayTimer, 0);
  for (let i = 0; i < 60 && s.pipesFilled === 0; i++) Engine.stepFixed(s);
  assert.equal(s.pipesFilled, 1);
  assert.equal(s.score, 200, 'Fast flow should double 100-pt pipe to 200');

  // Continue stepping without further pipes until spill
  for (let i = 0; i < 120 && s.status === 'playing'; i++) Engine.stepFixed(s);
  assert.equal(s.status, 'gameover');
});
