'use strict';
// Сборки: Fabric, Fabric API, LeoVisuals и профиль в официальном лаунчере. Саму игру и вход в аккаунт делает он.
const fs = require('fs'), path = require('path'), os = require('os');
const zip = require('./zip');

const VERSIONS = ['1.21.11', '1.21.4', '1.21.1', '1.21', '1.20.1'];
const NO_SHADERS = ['1.21.11'];
const GH = 'https://api.github.com/repos/', MOD = 'Yanvarrofficial/LeoVisuals';
const META = 'https://meta.fabricmc.net', MODRINTH = 'https://api.modrinth.com/v2';
const PROFILES = ['launcher_profiles.json', 'launcher_profiles_microsoft_store.json'];
const MODFILE = /^LeoVisuals-(\d+(?:\.\d+)+)-mc(\d+(?:\.\d+)+)\.jar$/, APIFILE = /^fabric-api-(.+)\.jar$/;

class Say extends Error { constructor(code, text) { super(text); this.code = code; } }

const cmp = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0); return 0; };
const load = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '')); } catch { return d; } };
/** Сначала рядом, потом на место: выключение питания не оставит пустой файл. */
const save = (f, o) => { fs.mkdirSync(path.dirname(f), { recursive: true }); const t = f + '.new'; fs.writeFileSync(t, typeof o === 'string' ? o : JSON.stringify(o, null, 2)); fs.renameSync(t, f); };

module.exports = function game({ net, dir, minecraft, sys, icon = 'Grass', total = os.totalmem() }) {
  const cache = n => path.join(dir, 'cache', n), home = mc => path.join(dir, 'instances', mc), modsDir = mc => path.join(home(mc), 'mods');
  const info = mc => load(path.join(home(mc), 'leo.json'), {}), note = (mc, o) => save(path.join(home(mc), 'leo.json'), { ...info(mc), ...o });
  const RAM = Math.max(2, Math.floor(total / 2 ** 30 + .3)), ramMax = Math.max(2, Math.min(16, RAM - 2));

  // ---------- настройки ----------
  const setFile = path.join(dir, 'settings.json');
  const base = { mc: '1.21.4', channel: 'release', auto: true, hide: true, sound: true, show: true, font: 'leo', ram: Math.min(4, ramMax) };
  function settings() {
    const s = { ...base, ...load(setFile, {}) };
    if (!VERSIONS.includes(s.mc)) s.mc = base.mc;
    if (!['release', 'beta'].includes(s.channel)) s.channel = 'release';
    for (const k of ['auto', 'hide', 'sound', 'show']) s[k] = !!s[k];
    if (!['leo', 'pixel'].includes(s.font)) s.font = 'leo';
    s.ram = Math.max(2, Math.min(ramMax, Math.round(+s.ram || base.ram)));
    return s;
  }
  function set(k, v) { if (!(k in base)) return settings(); save(setFile, { ...settings(), [k]: v }); const s = settings(); save(setFile, s); return s; }

  // ---------- что уже стоит ----------
  const ls = d => { try { return fs.readdirSync(d); } catch { return []; } };
  function mine(mc) {
    const l = ls(modsDir(mc));
    const m = l.map(f => f.match(MODFILE)).filter(m => m && m[2] === mc).sort((a, b) => cmp(b[1], a[1]))[0], a = l.find(f => APIFILE.test(f));
    return { mod: m ? m[1] : null, modFile: m?.[0], api: a || null, loader: info(mc).loader || null };
  }
  const ready = mc => { const m = mine(mc); return !!(m.mod && m.api && m.loader && fs.existsSync(path.join(minecraft, 'versions', m.loader, m.loader + '.json'))); };
  const profileFiles = () => PROFILES.map(f => path.join(minecraft, f)).filter(f => fs.existsSync(f));

  function state() {
    return { settings: settings(), ramMax, ram: RAM, official: profileFiles().length > 0,
      versions: VERSIONS.map(mc => { const i = info(mc), m = mine(mc); return { mc, shaders: !NO_SHADERS.includes(mc), ready: ready(mc), mod: m.mod, prev: prev(mc)?.[1] || null, skip: i.skip || null }; }) };
  }

  // ---------- выпуски мода ----------
  async function releases() {
    const { data, stale } = await net.json(GH + MOD + '/releases?per_page=40', cache('releases.json'));
    const l = (Array.isArray(data) ? data : []).filter(r => !r.draft).map(r => ({
      version: String(r.tag_name || '').replace(/^v/, ''), beta: !!r.prerelease, at: r.published_at, text: String(r.body || '').slice(0, 4000),
      files: (r.assets || []).map(a => ({ m: String(a.name).match(MODFILE), a })).filter(x => x.m).map(({ m, a }) => ({ mc: m[2], version: m[1], name: a.name, size: a.size, url: a.browser_download_url, sum: /^sha256:[0-9a-f]{64}$/.test(a.digest || '') ? { sha256: a.digest.slice(7) } : null })),
    }));
    return { list: l, stale };
  }
  function pick(list, mc, channel, skip) {
    return list.filter(r => channel === 'beta' || !r.beta).flatMap(r => r.files).filter(f => f.mc === mc && f.version !== skip).sort((a, b) => cmp(b.version, a.version))[0] || null;
  }

  // ---------- части сборки ----------
  const busy = e => ['EBUSY', 'EPERM', 'EACCES'].includes(e.code) ? new Say('busy', 'Файл мода занят. Закрой Minecraft и попробуй ещё раз') : e;
  const move = (a, b) => { try { fs.mkdirSync(path.dirname(b), { recursive: true }); fs.rmSync(b, { force: true }); fs.renameSync(a, b); } catch (e) { throw busy(e); } };
  const oldDir = mc => path.join(home(mc), 'previous');
  const prev = mc => ls(oldDir(mc)).map(f => f.match(MODFILE)).find(m => m && m[2] === mc) || null;

  async function loader(mc, step, signal, force) {
    const was = info(mc).loader, jf = id => path.join(minecraft, 'versions', id, id + '.json');
    let id = was && !force && fs.existsSync(jf(was)) ? was : null, fresh = null;
    try {
      const { data } = await net.json(`${META}/v2/versions/loader/${mc}`, cache(`loader-${mc}.json`));
      const v = data.find(x => x.loader?.stable) || data[0];
      if (v && /^[\w.+-]+$/.test(v.loader.version)) fresh = v.loader.version;
    } catch (e) { if (!id) throw e; }
    if (fresh && id !== `fabric-loader-${fresh}-${mc}`) {
      try {
        const { data: p } = await net.json(`${META}/v2/versions/loader/${mc}/${fresh}/profile/json`, cache(`profile-${mc}-${fresh}.json`));
        if (p.inheritsFrom !== mc || !Array.isArray(p.libraries)) throw new Error('Fabric прислал не тот профиль');
        id = `fabric-loader-${fresh}-${mc}`; p.id = id;
        save(jf(id), p);
      } catch (e) { if (!id) throw e; }
    }
    // официальный лаунчер скачал бы это сам, но у него нет докачки после обрыва
    const libs = (load(jf(id), {}).libraries || []).map(l => ({ l, m: String(l.name).split(':') })).filter(x => x.m.length === 3 && x.m.every(s => /^[\w.+-]+$/.test(s) && !/^\.+$/.test(s)));
    let n = 0;
    for (const { l, m: [g, a, v] } of libs) {
      const p = `${g.replace(/\./g, '/')}/${a}/${v}/${a}-${v}.jar`;
      step('Fabric', n / libs.length);
      try { await net.download({ urls: [(l.url || 'https://maven.fabricmc.net/').replace(/\/?$/, '/') + p], file: path.join(minecraft, 'libraries', ...p.split('/')), sum: l.sha1 ? { sha1: l.sha1 } : null, size: l.size, signal, onBytes: (b, t) => step('Fabric', (n + (t ? b / t : 0)) / libs.length) }); }
      catch (e) { if (signal?.aborted) throw e; /* остальное докачает официальный лаунчер */ }
      n++;
    }
    note(mc, { loader: id });
  }

  async function findApi(mc) {
    try {
      const { data } = await net.json(`${MODRINTH}/project/fabric-api/version?loaders=${encodeURIComponent('["fabric"]')}&game_versions=${encodeURIComponent(`["${mc}"]`)}`, cache(`api-${mc}.json`));
      const v = data.filter(x => x.version_type === 'release').sort((a, b) => b.date_published.localeCompare(a.date_published))[0], f = v && (v.files.find(x => x.primary) || v.files[0]);
      if (f) return { name: f.filename, urls: [f.url], sum: f.hashes, size: f.size };
    } catch { /* спросим у GitHub */ }
    for (let p = 1; p <= 4; p++) {
      const { data } = await net.json(`${GH}FabricMC/fabric-api/releases?per_page=100&page=${p}`, cache(`fabric-api-${p}.json`));
      for (const r of data) if (!r.prerelease && String(r.tag_name).endsWith('+' + mc)) {
        const a = (r.assets || []).find(a => a.name === `fabric-api-${r.tag_name}.jar`);
        if (a) return { name: a.name, urls: [a.browser_download_url], sum: a.digest?.startsWith('sha256:') ? { sha256: a.digest.slice(7) } : null, size: a.size };
      }
      if (data.length < 100) break;
    }
    throw new Say('net', 'Не нашёл Fabric API для ' + mc);
  }
  async function api(mc, step, signal, force) {
    const now = mine(mc).api;
    let f; try { f = await findApi(mc); } catch (e) { if (now && !force) return; throw e; }
    if (!APIFILE.test(f.name) || f.name !== path.basename(f.name)) throw new Say('net', 'Странное имя файла Fabric API');
    const got = path.join(dir, 'files', f.name);
    try {
      // Fabric API с Modrinth может не дойти, а тот же файл есть на GitHub
      const tag = f.name.match(APIFILE)[1], urls = [...f.urls, `https://github.com/FabricMC/fabric-api/releases/download/${encodeURIComponent(tag)}/${encodeURIComponent(f.name)}`];
      await net.download({ urls: [...new Set(urls)], file: got, sum: f.sum, size: f.size, signal, onBytes: (b, t) => step('Fabric API', t ? b / t : 0) });
    } catch (e) { if (now && !force && !signal?.aborted) return; throw e; }
    for (const o of ls(modsDir(mc))) if (APIFILE.test(o) && o !== f.name) try { fs.rmSync(path.join(modsDir(mc), o), { force: true }); } catch (e) { throw busy(e); }
    put(got, path.join(modsDir(mc), f.name));
  }
  const put = (a, b) => { try { fs.mkdirSync(path.dirname(b), { recursive: true }); fs.copyFileSync(a, b); } catch (e) { throw busy(e); } };

  async function mod(mc, step, signal, force) {
    const now = mine(mc), s = settings(), i = info(mc);
    if (now.mod && !force && !s.auto) return null;
    let r; try { r = await releases(); } catch (e) { if (now.mod && !force) return { warn: 'Не получилось проверить обновления' }; throw e; }
    const f = pick(r.list, mc, s.channel, i.skip);
    if (!f) { if (now.mod) return null; throw new Say('none', `Для ${mc} пока нет файла LeoVisuals`); }
    if (now.mod && !force && cmp(f.version, now.mod) <= 0) return r.stale ? { warn: 'Не получилось проверить обновления' } : null;
    const got = path.join(dir, 'files', f.name);
    try { await net.download({ urls: [f.url], file: got, sum: f.sum, size: f.size, signal, onBytes: (b, t) => step('LeoVisuals ' + f.version, t ? b / t : 0) }); }
    catch (e) { if (now.mod && !force && !signal?.aborted) return { warn: `Обновление ${f.version} не скачалось, запускаю ${now.mod}` }; throw e; }
    const meta = zip(got, 'fabric.mod.json');
    if (!meta || JSON.parse(meta).id !== 'leovisuals') { fs.rmSync(got, { force: true }); throw new Say('net', 'Файл мода повреждён. Попробуй ещё раз'); }
    if (now.modFile && now.modFile !== f.name) {
      for (const o of ls(oldDir(mc))) fs.rmSync(path.join(oldDir(mc), o), { force: true });
      move(path.join(modsDir(mc), now.modFile), path.join(oldDir(mc), now.modFile));
    }
    for (const o of ls(modsDir(mc))) if (MODFILE.test(o) && o !== f.name) try { fs.rmSync(path.join(modsDir(mc), o), { force: true }); } catch (e) { throw busy(e); }
    put(got, path.join(modsDir(mc), f.name));
    return now.mod && now.mod !== f.version ? { from: now.mod, to: f.version } : null;
  }

  /** Вернуть прошлую версию. Ту, что не понравилась, больше не предлагаем, но следующую — да. */
  function rollback(mc) {
    const p = prev(mc), now = mine(mc);
    if (!p) throw new Say('none', 'Прошлой версии нет');
    const spare = path.join(oldDir(mc), p[0]), hold = path.join(home(mc), 'hold.jar');
    move(spare, hold);
    try { if (now.modFile) move(path.join(modsDir(mc), now.modFile), path.join(oldDir(mc), now.modFile)); } catch (e) { fs.renameSync(hold, spare); throw e; }
    move(hold, path.join(modsDir(mc), p[0]));
    note(mc, { skip: now.mod && cmp(now.mod, p[1]) > 0 ? now.mod : null });
    return { from: now.mod, to: p[1] };
  }

  /** Новая сборка начинает с настроек и списка серверов обычной игры. */
  function first(mc) {
    if (info(mc).made) return;
    fs.mkdirSync(modsDir(mc), { recursive: true });
    for (const f of ['options.txt', 'servers.dat']) { const a = path.join(minecraft, f), b = path.join(home(mc), f); if (fs.existsSync(a) && !fs.existsSync(b)) try { fs.copyFileSync(a, b); } catch { /* обойдёмся без них */ } }
    note(mc, { made: new Date().toISOString() });
  }

  function profile(mc) {
    const files = profileFiles(), s = settings(), now = new Date().toISOString();
    if (!files.length) throw new Say('official', 'Не нашёл официальный лаунчер Minecraft');
    for (const f of files) {
      const j = load(f, null);
      if (!j || typeof j !== 'object') throw new Say('official', 'Файл профилей лаунчера Minecraft повреждён. Открой лаунчер и закрой его, потом попробуй снова');
      const b = path.join(dir, 'backup', path.basename(f)); if (!fs.existsSync(b)) save(b, j);
      const key = 'leolauncher-' + mc, p = (j.profiles ||= {})[key] || {};
      j.profiles[key] = { ...p, name: 'LeoLauncher ' + mc, type: 'custom', created: p.created || now, lastUsed: now, icon, gameDir: home(mc), lastVersionId: info(mc).loader,
        javaArgs: `-Xmx${s.ram}G -XX:+UnlockExperimentalVMOptions -XX:+UseG1GC -XX:G1NewSizePercent=20 -XX:G1ReservePercent=20 -XX:MaxGCPauseMillis=50 -XX:G1HeapRegionSize=32M` };
      save(f, j);
    }
  }

  // ---------- кнопки ----------
  async function prepare(mc, on = () => {}, signal, force) {
    if (!VERSIONS.includes(mc)) throw new Say('none', 'Нет такой версии');
    if (!profileFiles().length) throw new Say('official', 'Не нашёл официальный лаунчер Minecraft');
    const W = [['mod', mod], ['api', api], ['loader', loader]]; let res = null;
    first(mc);
    for (let i = 0; i < W.length; i++) { const r = await W[i][1](mc, (t, k) => on({ text: t, part: (i + Math.min(1, k)) / W.length }), signal, force); if (i === 0) res = r; }
    on({ text: 'Готово', part: 1 });
    return res;
  }
  async function play(mc, on, signal) {
    const res = await prepare(mc, on, signal);
    // открытый лаунчер при выходе запишет свои старые профили поверх нашего
    if (await sys.running()) throw new Say('open', 'Закрой лаунчер Minecraft, чтобы он увидел сборку');
    profile(mc);
    await sys.open();
    return res;
  }

  /** В какую сборку сейчас играют: самый свежий журнал игры после since. */
  function playing(since) {
    let best = null;
    for (const mc of VERSIONS) try { const t = fs.statSync(path.join(home(mc), 'logs', 'latest.log')).mtimeMs; if (t >= since && (!best || t > best.t)) best = { t, mc }; } catch { /* не запускали */ }
    return best && { mc: best.mc, v: mine(best.mc).mod || '' };
  }

  // ---------- моды ----------
  const FILE = /^[^\\/:*?"<>|]+\.jar(\.disabled)?$/i;
  function mods(mc) {
    return ls(modsDir(mc)).filter(f => FILE.test(f)).map(f => {
      let j = {}; try { j = JSON.parse(zip(path.join(modsDir(mc), f), 'fabric.mod.json')?.toString('utf8') || '{}'); } catch { /* покажем имя файла */ }
      const s = v => typeof v === 'string' ? v.slice(0, 200) : '';
      return { file: f, on: !/\.disabled$/i.test(f), own: MODFILE.test(f) || APIFILE.test(f), name: s(j.name) || f.replace(/\.jar.*$/i, ''), version: s(j.version), text: s(j.description) };
    }).sort((a, b) => b.own - a.own || a.name.localeCompare(b.name));
  }
  const safe = (mc, f) => { if (!VERSIONS.includes(mc) || !FILE.test(f) || f !== path.basename(f)) throw new Say('none', 'Нет такого мода'); return path.join(modsDir(mc), f); };
  function toggle(mc, f) { const a = safe(mc, f); if (MODFILE.test(f) || APIFILE.test(f)) throw new Say('none', 'Без этого мода сборка не работает'); move(a, /\.disabled$/i.test(f) ? a.replace(/\.disabled$/i, '') : a + '.disabled'); return mods(mc); }
  function add(mc, files) {
    let bad = [];
    for (const f of files) { if (/\.jar$/i.test(f) && FILE.test(path.basename(f)) && zip(f, 'fabric.mod.json')) put(f, path.join(modsDir(mc), path.basename(f))); else bad.push(path.basename(f)); }
    return { mods: mods(mc), bad };
  }

  return { VERSIONS, state, set, settings, releases, prepare, play, rollback, mods, toggle, add, home, safe, playing, repair: (mc, on, s) => prepare(mc, on, s, true), Say, cmp, pick };
};
