'use strict';
// Всё, что связано с официальным лаунчером Minecraft на этом компьютере.
const cp = require('child_process'), fs = require('fs'), path = require('path');

module.exports = function windows({ shell, log = () => { }, platform = process.platform, env = process.env, exec = cp.execFile, spawn = cp.spawn, wait = 9000 } = {}) {
  const run = (f, a) => new Promise(r => exec(f, a, { windowsHide: true, timeout: 20000 }, (e, out) => { if (e) log(`${f}: ${e.message}`); r(e ? '' : String(out)); }));
  const start = (f, a, cwd) => new Promise(r => { const p = spawn(f, a, { detached: true, stdio: 'ignore', cwd }); p.on('error', e => { log(`${f}: ${e.message}`); r(); }); p.on('spawn', () => { p.unref(); r(); }); });
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const has = f => { try { return fs.existsSync(f); } catch { return false; } };

  /** Открыт ли лаунчер. Minecraft.exe — лаунчер из Microsoft Store, Minecraft.Windows.exe — Bedrock, он нам не мешает. */
  async function running() {
    if (platform !== 'win32') return false;
    return /^"(MinecraftLauncher|Minecraft)\.exe"/im.test(await run('tasklist.exe', ['/FO', 'CSV', '/NH']));
  }

  /** Идёт ли сейчас игра на Java. */
  async function game() { return platform === 'win32' && /^"javaw?\.exe"/im.test(await run('tasklist.exe', ['/FO', 'CSV', '/NH'])); }

  /** Ярлыки из «Пуска»: они знают, куда поставлен лаунчер. */
  function links() {
    const out = [], look = (d, n) => { let l; try { l = fs.readdirSync(d, { withFileTypes: true }); } catch { return; } for (const e of l) { const f = path.join(d, e.name); if (e.isDirectory() && n) look(f, n - 1); else if (/^Minecraft Launcher.*\.lnk$/i.test(e.name)) out.push(f); } };
    for (const d of [env.ProgramData, env.APPDATA].filter(Boolean)) look(path.join(d, 'Microsoft', 'Windows', 'Start Menu', 'Programs'), 2);
    return out;
  }
  /** Get-StartApps перечисляет всё, что есть в «Пуске», вместе с кодом запуска. */
  async function apps() {
    const t = await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', "Get-StartApps | Where-Object { $_.Name -like '*Minecraft*' } | ForEach-Object { $_.Name + '|' + $_.AppID }"]);
    const l = t.split(/\r?\n/).map(s => s.trim().split('|')).filter(x => x.length === 2 && x[1] && !/["]/.test(x[1]));
    log('в «Пуске»: ' + (l.map(x => x.join(' = ')).join('; ') || 'ничего'));
    return l.filter(([n, id]) => /launcher/i.test(n) || /4297127D64EC6/i.test(id)).map(x => x[1]);
  }

  async function open() {
    if (platform !== 'win32') throw new Error('Бета работает только на Windows');
    const app = id => start('explorer.exe', ['shell:AppsFolder\\' + id]), exe = f => start(f, [], path.dirname(f));
    const store = 'Microsoft.4297127D64EC6_8wekyb3d8bbwe', ways = [];
    if (env.LOCALAPPDATA && has(path.join(env.LOCALAPPDATA, 'Packages', store))) ways.push(['Microsoft Store', () => app(store + '!Minecraft')]);
    for (const d of [env['ProgramFiles(x86)'], env.ProgramFiles].filter(Boolean)) { const f = path.join(d, 'Minecraft Launcher', 'MinecraftLauncher.exe'); if (has(f)) ways.push([f, () => exe(f)]); }
    for (const f of links()) ways.push([f, () => shell.openPath(f)]);
    for (const c of 'CDEFGH') { const f = `${c}:\\XboxGames\\Minecraft Launcher\\Content\\Minecraft.exe`; if (has(f)) ways.push([f, () => exe(f)]); }
    ways.push(['Get-StartApps', async () => { for (const id of await apps()) { await app(id); if (await came()) return; } }]);
    for (const [n, go] of ways) {
      log('открываю лаунчер Minecraft: ' + n);
      try { const e = await go(); if (typeof e === 'string' && e) log(e); } catch (e) { log(e.message); }
      if (await came()) { log('открылся'); return; }
    }
    throw Object.assign(new Error('Сборка готова и уже выбрана. Сам лаунчер Minecraft открыть не получилось: открой его через «Пуск» и нажми «Играть»'), { code: 'manual' });
  }
  async function came() { for (let t = 0; t < wait; t += 600) { await sleep(Math.min(600, wait)); if (await running()) return true; } return false; }
  return { running, open, game };
};
