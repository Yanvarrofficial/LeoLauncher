'use strict';
const test = require('node:test'), ok = require('node:assert/strict'), { EventEmitter } = require('events'), fs = require('fs'), os = require('os'), path = require('path');
function pc(t, { works, start = '', store }) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'win-')); t.after(() => fs.rmSync(d, { recursive: true })); const calls = []; let on = false;
  if (store) fs.mkdirSync(path.join(d, 'Packages', 'Microsoft.4297127D64EC6_8wekyb3d8bbwe'), { recursive: true });
  const lnk = path.join(d, 'Microsoft/Windows/Start Menu/Programs/Minecraft Launcher'); fs.mkdirSync(lnk, { recursive: true }); fs.writeFileSync(path.join(lnk, 'Minecraft Launcher.lnk'), '');
  const hit = s => { calls.push(s); if (works && s.includes(works)) on = true; };
  const w = require('../core/windows')({ platform: 'win32', env: { LOCALAPPDATA: d, ProgramData: d }, wait: 5, log() { }, shell: { openPath: async f => { hit(f); return ''; } },
    exec: (f, a, o, cb) => cb(null, f === 'tasklist.exe' ? `"Minecraft.Windows.exe","1"\r\n${on ? '"Minecraft.exe","2"\r\n' : ''}` : start),
    spawn: (f, a) => { hit(f + ' ' + a.join(' ')); const e = new EventEmitter(); e.unref = () => { }; setImmediate(() => e.emit('spawn')); return e; } });
  return { w, calls };
}
test('Bedrock не считается лаунчером', async t => ok.equal(await pc(t, {}).w.running(), false));
test('Microsoft Store — с первого раза', async t => { const { w, calls } = pc(t, { store: true, works: 'AppsFolder' }); await w.open(); ok.equal(calls.length, 1); });
test('не вышло — пробует ярлык', async t => { const { w, calls } = pc(t, { store: true, works: '.lnk' }); await w.open(); ok.equal(calls.length, 2); });
test('последняя надежда — список «Пуска»', async t => { const { w, calls } = pc(t, { works: 'Some!App', start: 'Minecraft for Windows|Microsoft.MinecraftUWP!App\r\nMinecraft Launcher|Some!App\r\n' }); await w.open(); ok.ok(!calls.some(c => c.includes('UWP'))); });
test('ничего не вышло — просит открыть вручную', async t => ok.rejects(pc(t, {}).w.open(), e => e.code === 'manual'));
