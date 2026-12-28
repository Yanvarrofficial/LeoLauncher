'use strict';
const { app, BrowserWindow, ipcMain, net: web, shell, dialog, session, safeStorage, powerMonitor } = require('electron');
const path = require('path'), fs = require('fs');

app.setName('LeoLauncher');
if (process.env.LEO_DATA) app.setPath('userData', process.env.LEO_DATA);
// второй запуск только показывает уже открытое окно
if (!app.requestSingleInstanceLock()) app.exit(0);

let win, G, L, sys, job = null; const born = Date.now(); let leaving = false;
const LINKS = { minecraft: 'https://www.minecraft.net/ru-ru/download', site: 'https://yanvarrofficial.github.io/LeoVisuals/', github: 'https://github.com/Yanvarrofficial/LeoLauncher', issues: 'https://github.com/Yanvarrofficial/LeoLauncher/issues' };
const log = s => { try { const f = path.join(app.getPath('userData'), 'launcher.log'); if (fs.existsSync(f) && fs.statSync(f).size > 1 << 20) fs.rmSync(f); fs.appendFileSync(f, new Date().toISOString() + ' ' + s + '\n'); } catch { /* журнал не важнее запуска */ } };
const tell = (n, d) => { if (alive()) win.webContents.send(n, d); };

function core() {
  const dir = app.getPath('userData'), minecraft = process.env.LEO_MINECRAFT || path.join(app.getPath('appData'), '.minecraft');
  const net = require('./core/net')((u, o) => web.fetch(u, o), { agent: `Yanvarrofficial/LeoLauncher/${app.getVersion()}` });
  const icon = 'data:image/png;base64,' + fs.readFileSync(path.join(__dirname, 'ui', 'icon128.png')).toString('base64');
  G = require('./core/game')({ net, dir, minecraft, icon, sys: sys = require('./core/windows')({ shell, log }) });
  // вход хранится зашифрованным: прочитать его может только эта учётная запись Windows
  L = require('./core/leo')({ fetch: (u, o) => web.fetch(u, o), file: path.join(dir, 'leopulse.dat'), visible: () => G.settings().show,
    seal: s => { if (!safeStorage.isEncryptionAvailable()) throw new Error('Windows не даёт сохранить вход'); return safeStorage.encryptString(s); }, unseal: b => safeStorage.decryptString(b) });
}

/** Все ответы окну одного вида: { ok } или { error, code }. */
function on(name, f) {
  ipcMain.handle(name, async (e, ...a) => {
    if (e.senderFrame !== win?.webContents.mainFrame) return { error: 'Нет доступа' };
    try { return { ok: await f(...a) }; }
    catch (x) { if (x.name === 'AbortError' || x.code === 'stop') return { error: 'Остановлено', code: 'stop' }; log(`${name}: ${x.stack || x}`); return { error: x.message || String(x), code: x.code }; }
  });
}
async function work(f) {
  if (job) throw new Error('Подожди, предыдущее ещё не закончилось');
  job = new AbortController();
  let last = 0;
  const step = s => { const t = Date.now(); if (t - last > 60 || s.part === 1) { last = t; tell('step', s); win?.setProgressBar(s.part < 1 ? s.part : -1); } };
  try { return await f(step, job.signal); } finally { job = null; win?.setProgressBar(-1); }
}

function api() {
  const mc = v => { if (!G.VERSIONS.includes(v)) throw new Error('Нет такой версии'); return v; };
  on('state', () => ({ ...G.state(), app: app.getVersion() }));
  on('set', (k, v) => { const s = G.set(String(k), v); if (k === 'show') beat(); return s; });
  on('news', async () => { const { list, stale } = await G.releases(); return { stale, list: list.slice(0, 8).map(({ version, beta, at, text }) => ({ version, beta, at, text })) }; });
  on('prepare', v => work((s, g) => G.prepare(mc(v), s, g)));
  on('play', v => work(async (s, g) => { const r = await G.play(mc(v), s, g); if (G.settings().hide) setTimeout(() => win?.minimize(), 2500); return r; }));
  on('repair', v => work((s, g) => G.repair(mc(v), s, g)));
  on('stop', () => { job?.abort(Object.assign(new Error('Остановлено'), { code: 'stop' })); });
  on('rollback', v => { if (job) throw new Error('Подожди, идёт установка'); return G.rollback(mc(v)); });
  on('mods', v => G.mods(mc(v)));
  on('toggle', (v, f) => G.toggle(mc(v), String(f)));
  on('remove', async (v, f) => { const p = G.safe(mc(v), String(f)); await shell.trashItem(p); return G.mods(v); });
  on('add', async v => { mc(v); const r = await dialog.showOpenDialog(win, { title: 'Добавить моды', properties: ['openFile', 'multiSelections'], filters: [{ name: 'Моды Fabric', extensions: ['jar'] }] }); return r.canceled ? { mods: G.mods(v), bad: [] } : G.add(v, r.filePaths); });
  on('folder', async (v, w) => { const d = w === 'mods' ? path.join(G.home(mc(v)), 'mods') : G.home(mc(v)); fs.mkdirSync(d, { recursive: true }); const e = await shell.openPath(d); if (e) throw new Error(e); });
  on('link', n => { if (Object.hasOwn(LINKS, n)) return shell.openExternal(LINKS[n]); });
  on('log', () => shell.showItemInFolder(path.join(app.getPath('userData'), 'launcher.log')));
  on('account', () => L.me());
  on('login', async (a, b) => { const m = await L.login(a, b); beat(); return m; });
  on('reset', m => L.reset(m));
  on('logout', () => L.logout());
  on('friends', f => L.friends(!!f));
  on('suggest', () => L.suggest());
  for (const n of ['ask', 'accept', 'block']) on(n, p => L[n](String(p)));
  on('unfriend', p => L.remove(String(p)));
  on('update', () => { leaving = true; require('electron-updater').autoUpdater.quitAndInstall(true, true); });
}

/** Раз в минуту смотрим, идёт ли игра. В базу это уходит, только если что-то изменилось. */
let beating = false;
async function beat() {
  if (beating || !L.me()) return; beating = true;
  try { const p = await sys.game() ? G.playing(born) : null; await L.beat(p ? { st: 'play', mc: p.mc, v: p.v } : { st: 'on' }); } finally { beating = false; }
}
function presence() {
  setTimeout(beat, 1500); setInterval(beat, 60e3); powerMonitor.on('resume', () => setTimeout(beat, 5000));
  let bye = false;
  app.on('before-quit', e => { setTimeout(() => app.exit(0), 5000); if (bye || leaving || !L.me()) return; e.preventDefault(); bye = true; Promise.race([L.bye(), new Promise(r => setTimeout(r, 1500))]).finally(() => app.quit()); });
}

/** Сам лаунчер обновляется тихо: скачал — предложил перезапуск. */
function selfUpdate() {
  if (!app.isPackaged) return;
  const { autoUpdater: u } = require('electron-updater');
  u.logger = null; u.allowPrerelease = true;
  u.on('update-downloaded', i => tell('fresh', i.version));
  u.on('error', e => log('обновление лаунчера: ' + e.message));
  const go = () => u.checkForUpdates().catch(() => { });
  go(); setInterval(go, 4 * 3600e3);
}

// ---------- запуск ----------
const SMOKE = process.env.LEO_SMOKE, plainFile = () => path.join(app.getPath('userData'), 'no-gpu');
// видеокарта однажды подвела — рисуем без неё
if (process.argv.includes('--safe') || fs.existsSync(plainFile())) app.disableHardwareAcceleration();

/** Не запустились — говорим об этом, а не висим в диспетчере задач без окна. */
function dead(e) {
  const t = e?.stack || String(e); log('не запустился: ' + t);
  if (SMOKE) { fs.writeFileSync(SMOKE, JSON.stringify({ error: t })); app.exit(1); return; }
  dialog.showErrorBox('LeoLauncher не запустился', `${e?.message || e}\n\nПодробности в файле ${path.join(app.getPath('userData'), 'launcher.log')}`);
  app.exit(1);
}
process.on('uncaughtException', e => { if (win && !win.isDestroyed() && win.isVisible()) log('ошибка: ' + (e?.stack || e)); else dead(e); });
process.on('unhandledRejection', e => log('ошибка: ' + (e?.stack || e)));

const alive = () => win && !win.isDestroyed();
function show(why) { if (alive() && !win.isVisible()) { log('окно: ' + why); win.show(); } }
function open() {
  if (alive()) { if (win.isMinimized()) win.restore(); show('повторный запуск'); win.focus(); return; }
  win = new BrowserWindow({ width: 1060, height: 680, minWidth: 860, minHeight: 580, show: false, title: 'LeoLauncher', backgroundColor: '#141923', icon: path.join(__dirname, 'ui', 'icon128.png'),
    titleBarStyle: 'hidden', titleBarOverlay: { color: '#0f131b', symbolColor: '#a3afc3', height: 40 },
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false } });
  const c = win.webContents;
  c.setWindowOpenHandler(() => ({ action: 'deny' }));
  c.on('will-navigate', e => e.preventDefault());
  c.on('did-fail-load', (e, code, text) => log(`страница не загрузилась: ${code} ${text}`));
  c.on('render-process-gone', (e, d) => { log('страница упала: ' + JSON.stringify(d)); if (d.reason !== 'clean-exit' && alive()) setTimeout(() => alive() && c.reload(), 1000); });
  win.once('ready-to-show', () => show('готово'));
  // первый кадр может и не прийти, окно всё равно должно появиться
  setTimeout(() => show('не дождались первого кадра'), 4000);
  win.loadFile(path.join(__dirname, 'ui', 'index.html')).catch(e => log('страница: ' + e.message));
}
app.on('child-process-gone', (e, d) => {
  log('процесс упал: ' + JSON.stringify(d));
  if (d.type === 'GPU' && !['clean-exit', 'killed'].includes(d.reason) && !fs.existsSync(plainFile())) { try { fs.writeFileSync(plainFile(), ''); } catch { return; } app.relaunch(); app.exit(0); }
});
app.on('second-instance', () => { try { open(); } catch (e) { dead(e); } });
app.on('window-all-closed', () => app.quit());

/** Проверка при сборке: то же приложение на настоящей Windows, но с пустыми папками. */
async function smoke() {
  await new Promise(r => setTimeout(r, 6000));
  const page = await win.webContents.executeJavaScript(`(async()=>{document.querySelector('[data-tab=friends]').click();await new Promise(r=>setTimeout(r,800));return{versions:document.querySelectorAll('#versions button').length,big:document.querySelector('#big').textContent,login:!document.querySelector('#login').hidden}})()`);
  const { safeStorage: k } = require('electron'), res = { visible: win.isVisible(), ...page, crypt: k.isEncryptionAvailable() && k.decryptString(k.encryptString('лео')) === 'лео', running: await sys.running(), game: await sys.game() };
  fs.writeFileSync(SMOKE, JSON.stringify(res)); app.exit(0);
}

app.whenReady().then(async () => {
  log(`запуск ${app.getVersion()}, ${process.platform} ${require('os').release()}`);
  session.defaultSession.setPermissionRequestHandler((w, p, cb) => cb(false));
  core(); api(); open();
  if (SMOKE) return smoke();
  presence(); try { selfUpdate(); } catch (e) { log('обновление лаунчера: ' + e.message); }
}).catch(dead);
