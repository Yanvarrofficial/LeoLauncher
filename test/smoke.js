'use strict';
// Запускает только что собранный LeoLauncher.exe. Окно не открылось — сборка останавливается, и сломанный выпуск никто не получит.
const { spawn } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
module.exports = async function smoke(ctx) {
  if (process.platform !== 'win32' && !process.env.LEO_SMOKE_ANY) return;
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'leo-smoke-')), out = path.join(d, 'result.json'), exe = ctx.exe || path.join(ctx.appOutDir, 'LeoLauncher.exe');
  const p = spawn(exe, ctx.args || [], { env: { ...process.env, LEO_SMOKE: out, LEO_DATA: path.join(d, 'data'), LEO_MINECRAFT: path.join(d, 'mc') }, stdio: ['ignore', 'pipe', 'pipe'] });
  let text = ''; for (const s of [p.stdout, p.stderr]) s.on('data', b => { text += b; });
  const code = await new Promise(r => { const t = setTimeout(() => { p.kill(); r('завис'); }, 90000); p.on('error', e => { clearTimeout(t); r(e.message); }); p.on('exit', c => { clearTimeout(t); r(c); }); });
  const read = f => { try { return fs.readFileSync(f, 'utf8'); } catch { return ''; } }, res = read(out), log = read(path.join(d, 'data', 'launcher.log'));
  console.log('  • проверка запуска:', code, res); if (log) console.log(log);
  const r = res ? JSON.parse(res) : {};
  if (code !== 0 || r.error || !r.visible || r.versions !== 5 || !r.login || (process.platform === 'win32' && !r.crypt)) throw new Error('LeoLauncher не прошёл проверку запуска\n' + (r.error || '') + text.slice(-4000));
};
