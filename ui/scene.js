'use strict';
// Небо и горы: те же, что в главном меню мода. Зависит от времени на часах.
(() => {
  const SKY = { night: ['#0a1230', '#22406f', '#5f86b8', '#31507f', '#16283f'], dawn: ['#4a5b9c', '#e6a08f', '#c9a7bd', '#7f7aa6', '#33405f'], day: ['#1f69b3', '#6fa9d6', '#a9c4dc', '#6c93b8', '#2f5672'], dusk: ['#33306e', '#e0806a', '#b07f9c', '#6a5488', '#2b2b4d'] };
  const h = new Date().getHours(), T = h < 5 || h >= 21 ? 'night' : h < 9 ? 'dawn' : h < 18 ? 'day' : 'dusk', P = SKY[T];
  const cv = document.getElementById('sky'), x = cv.getContext('2d'), calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fl = [...Array(80)].map(() => ({ x: Math.random(), y: Math.random(), s: .6 + Math.random() * 2, v: .02 + Math.random() * .05, p: Math.random() * 6 })), st = [...Array(80)].map(() => [Math.random(), Math.random() * .55, Math.random() < .2 ? 2 : 1]);
  let W, H, L = [], last = 0, mx = 0, px = 0, fast = 1;
  const img = new Image();
  const tint = (row, col) => { const c = document.createElement('canvas'); c.width = 1024; c.height = 254; const q = c.getContext('2d'), d = () => q.drawImage(img, 0, row * 256 + 1, 1024, 254, 0, 0, 1024, 254); d(); q.globalCompositeOperation = 'multiply'; q.fillStyle = col; q.fillRect(0, 0, 1024, 254); q.globalCompositeOperation = 'destination-in'; d(); return c; };
  const ridge = (c, hh, b, m) => { const a = H * hh, w = a * 4; let q = -w * .12 + px * m * W; while (q > 0) q -= w; for (; q < W; q += w - 1) x.drawImage(c, q, H * b - a, w, a); };
  function draw(t) {
    const dt = Math.min(.05, (t - last) / 1000 || 0); last = t; px += (mx - px) * Math.min(1, dt * 3);
    const g = x.createLinearGradient(0, 0, 0, H * .85); g.addColorStop(0, P[0]); g.addColorStop(1, P[1]); x.fillStyle = g; x.fillRect(0, 0, W, H);
    x.fillStyle = '#fff';
    if (T === 'night') for (const [a, b, s] of st) { x.globalAlpha = .35 + .5 * Math.abs(Math.sin(t / 1900 + a * 40)); x.fillRect(a * W, b * H, s, s); }
    x.globalAlpha = 1;
    if (L.length) { ridge(L[0], .6, .86, .01); ridge(L[1], .5, .95, .02); ridge(L[2], .36, 1, .036); }
    for (const f of fl) { f.y += f.v * dt * (1 + f.s * .5) * fast; if (f.y > 1.02) { f.y = -.02; f.x = Math.random(); } x.globalAlpha = .35 + f.s * .2; x.beginPath(); x.arc((f.x + Math.sin(t / 2400 + f.p) * .012 - px * .02 * f.s) * W, f.y * H, f.s, 0, 7); x.fill(); }
    x.globalAlpha = 1;
  }
  function size() { const d = Math.min(2, devicePixelRatio || 1); if (!cv.clientWidth) return; W = cv.clientWidth; H = cv.clientHeight; cv.width = W * d; cv.height = H * d; x.setTransform(d, 0, 0, d, 0, 0); draw(last); }
  let on = false; const loop = t => { if (!on) return; if (t - last > 30) draw(t); requestAnimationFrame(loop); };
  // в фоне не рисуем: видеокарта нужна игре
  const wake = () => { const now = !calm && !document.hidden && document.hasFocus() && cv.clientWidth > 0; if (now && !on) { on = true; requestAnimationFrame(loop); } else if (!now) on = false; };
  for (const e of ['focus', 'blur']) addEventListener(e, wake); document.addEventListener('visibilitychange', wake);
  new ResizeObserver(() => { size(); wake(); }).observe(cv);
  addEventListener('pointermove', e => { mx = e.clientX / innerWidth * 2 - 1; }, { passive: true });
  img.onload = () => { L = [0, 1, 2].map(i => tint(i, P[2 + i])); size(); wake(); }; img.src = 'ridge.webp';
  window.scene = { speed(v) { fast = v; } };
})();
