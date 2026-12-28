'use strict';
// Звуки рисуем сами: ни одного файла, и громкость не выше щелчка мыши.
window.sound = (() => {
  let c, on = true;
  function note(f, at, len, vol, type = 'triangle', to) {
    const t = c.currentTime + at, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + len);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .004); g.gain.exponentialRampToValueAtTime(.0001, t + len);
    o.connect(g).connect(c.destination); o.start(t); o.stop(t + len + .02);
  }
  const S = {
    tap: () => note(520, 0, .05, .06, 'triangle', 380),
    tab: () => note(430, 0, .07, .05, 'sine', 560),
    yes: () => { note(520, 0, .06, .05); note(780, .05, .08, .05); },
    off: () => { note(620, 0, .06, .05); note(420, .05, .08, .05); },
    go: () => { note(260, 0, .12, .09, 'triangle', 390); note(520, .06, .14, .05); },
    done: () => [523, 659, 784, 1047].forEach((f, i) => note(f, i * .08, .22, .05)),
    no: () => { note(300, 0, .14, .07, 'triangle', 220); note(220, .12, .2, .07, 'triangle', 160); },
    knock: () => { note(880, 0, .1, .05, 'sine'); note(1175, .1, .2, .05, 'sine'); },
  };
  function play(n) { if (!on || !S[n]) return; try { c ??= new AudioContext(); if (c.state === 'suspended') c.resume(); S[n](); } catch { /* без звука тоже можно */ } }
  addEventListener('click', e => {
    const b = e.target.closest('button,input[type=checkbox]'); if (!b || b.disabled) return;
    play(b.type === 'checkbox' ? b.checked ? 'yes' : 'off' : b.id === 'go' ? 'go' : b.dataset.tab || b.dataset.mc ? 'tab' : 'tap');
  }, true);
  return { play, set on(v) { on = v; } };
})();
