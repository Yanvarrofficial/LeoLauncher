'use strict';
// Загрузка файлов. Обрыв или тишина в сети не страшны: продолжаем с того же места.
const fs = require('fs'), path = require('path'), crypto = require('crypto');

class NetError extends Error {}

module.exports = function net(fetch, opt = {}) {
  const UA = opt.agent || 'LeoLauncher', QUIET = opt.quiet || 10000, SHORT = Math.min(QUIET, 4000), PAUSE = opt.pause ?? 700;
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  /** JSON с запасом: если сеть молчит, берём то, что сохранили в прошлый раз. */
  async function json(url, keep) {
    let saved = null;
    if (keep) try { saved = JSON.parse(fs.readFileSync(keep, 'utf8')); } catch { /* ещё не сохраняли */ }
    const old = () => { if (saved) return { data: saved.data, stale: true }; return null; };
    for (let i = 0; i < 2; i++) {
      const c = new AbortController(), t = setTimeout(() => c.abort(), QUIET);
      try {
        const h = { 'User-Agent': UA, Accept: 'application/json' };
        if (saved?.etag) h['If-None-Match'] = saved.etag;
        const r = await fetch(url, { headers: h, signal: c.signal, cache: 'no-store' });
        if (r.status === 304 && saved) return { data: saved.data, stale: false };
        if (r.status === 404) throw Object.assign(new NetError('Не найдено: ' + new URL(url).host), { status: 404 });
        if (!r.ok) { const o = old(); if (o) return o; throw Object.assign(new NetError(`${new URL(url).host} ответил ${r.status}`), { status: r.status }); }
        const data = await r.json();
        if (keep) { fs.mkdirSync(path.dirname(keep), { recursive: true }); fs.writeFileSync(keep, JSON.stringify({ etag: r.headers.get('etag'), data })); }
        return { data, stale: false };
      } catch (e) {
        if (e.status) throw e;
        if (i) { const o = old(); if (o) return o; throw new NetError(`${new URL(url).host} не отвечает. Проверь интернет, иногда помогает другая сеть`); }
        await sleep(PAUSE);
      } finally { clearTimeout(t); }
    }
  }

  function hash(file, kind) {
    return new Promise((ok, no) => { const h = crypto.createHash(kind); fs.createReadStream(file).on('error', no).on('data', d => h.update(d)).on('end', () => ok(h.digest('hex'))); });
  }
  /** Тот ли это файл. sum: {sha512|sha256|sha1: …}. */
  async function good(file, sum, size) {
    let s; try { s = fs.statSync(file); } catch { return false; }
    if (size && s.size !== size) return false;
    const k = ['sha512', 'sha256', 'sha1'].find(k => sum?.[k]);
    return k ? (await hash(file, k)) === sum[k].toLowerCase() : s.size > 0;
  }

  /** urls — одинаковый файл в разных местах. Пробуем по очереди, начатое не выбрасываем. */
  async function download({ urls, file, sum, size, signal, onBytes }) {
    if (await good(file, sum, size)) return false;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const part = file + '.part';
    let empty = 0, bad = 0, at = 0, cuts = 0;
    const have = () => { try { return fs.statSync(part).size; } catch { return 0; } };
    while (true) {
      signal?.throwIfAborted();
      const url = urls[at % urls.length], from = have();
      let got = 0, done = false;
      const c = new AbortController(), stop = () => c.abort();
      signal?.addEventListener('abort', stop);
      let t; const calm = () => { clearTimeout(t); t = setTimeout(stop, cuts ? SHORT : QUIET); };
      calm();
      let out;
      try {
        const h = { 'User-Agent': UA }; if (from) h.Range = `bytes=${from}-`;
        const r = await fetch(url, { headers: h, signal: c.signal, cache: 'no-store' });
        if (r.status === 416) { if (size && from === size) done = true; else fs.rmSync(part, { force: true }); }
        else if (!r.ok) at++;
        else {
          const more = r.status === 206 && from > 0;
          const len = +r.headers.get('content-length') || 0, whole = size || (more ? from + len : len);
          out = fs.openSync(part, more ? 'a' : 'w');
          let n = more ? from : 0;
          const rd = r.body.getReader();
          while (true) {
            const { done: end, value } = await rd.read();
            if (end) break;
            fs.writeSync(out, value); n += value.length; got += value.length; calm();
            onBytes?.(n, whole);
          }
          done = !whole || n >= whole;
        }
      } catch (e) { if (signal?.aborted) throw signal.reason; }
      finally { clearTimeout(t); signal?.removeEventListener('abort', stop); if (out !== undefined) fs.closeSync(out); }

      if (done) {
        if (await good(part, sum, size)) { fs.rmSync(file, { force: true }); fs.renameSync(part, file); return true; }
        fs.rmSync(part, { force: true });
        if (++bad >= 2) throw new NetError(`${path.basename(file)} скачивается повреждённым`);
        at++;
        continue;
      }
      cuts++;
      if (got > 1024) empty = 0; else { empty++; at++; }
      if (empty >= 2 * urls.length + 2) throw new NetError(`${new URL(url).host} обрывает загрузку. Попробуй ещё раз или другой интернет`);
      await sleep(got > 1024 ? 50 : PAUSE);
    }
  }
  return { json, download, good, NetError };
};
