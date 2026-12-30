'use strict';

(function (root) {
  let ctx = null;
  let muted = false;

  function ensureContext() {
    if (muted) return null;
    if (!ctx && typeof AudioContext !== 'undefined') {
      try { ctx = new AudioContext(); } catch { return null; }
    }
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function tone(freq, dur, type = 'triangle', gainVal = 0.08, endFreq = null) {
    const ac = ensureContext();
    if (!ac) return;
    const now = ac.currentTime;
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== null) osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + dur);
    gain.gain.setValueAtTime(gainVal, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(gain);
    gain.connect(ac.destination);
    osc.start(now);
    osc.stop(now + dur + 0.01);
  }

  const api = {
    setMuted(val) { muted = Boolean(val); },
    place() { tone(320, 0.05, 'triangle', 0.08, 420); },
    flow() { tone(440, 0.05, 'sine', 0.055, 520); },
    cross() { tone(660, 0.11, 'square', 0.08, 990); },
    stageClear() {
      tone(523, 0.09, 'square', 0.07);
      setTimeout(() => tone(659, 0.09, 'square', 0.07), 85);
      setTimeout(() => tone(1046, 0.16, 'square', 0.08), 170);
    },
    spill() { tone(180, 0.25, 'sawtooth', 0.09, 75); },
    countdown(beat) { tone(beat === 1 ? 880 : 520, 0.07, 'square', 0.06); },
    release() {
      if (!ctx) return;
      try {
        if (typeof ctx.close === 'function') ctx.close().catch(() => {});
        else if (typeof ctx.suspend === 'function') ctx.suspend().catch(() => {});
      } catch {}
      ctx = null;
    }
  };

  if (typeof root.addEventListener === 'function') {
    root.addEventListener('pagehide', () => api.release());
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.PipePanicAudio = api;
})(typeof globalThis !== 'undefined' ? globalThis : window);
