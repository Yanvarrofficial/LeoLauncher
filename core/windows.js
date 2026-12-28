'use strict';
// Всё, что связано с официальным лаунчером Minecraft на этом компьютере.
const { execFile, spawn } = require('child_process'), fs = require('fs'), path = require('path');
const run = (f, a) => new Promise(r => execFile(f, a, { windowsHide: true, timeout: 15000 }, (e, out) => r(e ? '' : String(out))));

/** Открыт ли лаунчер. Minecraft.exe — это лаунчер из Microsoft Store, а не сама игра. */
async function running() {
  if (process.platform !== 'win32') return false;
  return /^"(MinecraftLauncher|Minecraft)\.exe"/im.test(await run('tasklist.exe', ['/FO', 'CSV', '/NH']));
}

async function open() {
  if (process.platform !== 'win32') throw new Error('Бета работает только на Windows');
  // Windows сама знает, как запустить лаунчер, откуда бы его ни поставили
  const l = await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', "Get-StartApps | Where-Object { $_.Name -like 'Minecraft Launcher*' } | ForEach-Object { $_.AppID }"]);
  const id = l.split(/\r?\n/).map(s => s.trim()).find(s => s && !/["\r\n]/.test(s));
  if (id) { spawn('explorer.exe', ['shell:AppsFolder\\' + id], { detached: true, stdio: 'ignore' }).unref(); return; }
  for (const f of [process.env['ProgramFiles(x86)'], process.env.ProgramFiles, 'C:\\XboxGames'].filter(Boolean).flatMap(d => [path.join(d, 'Minecraft Launcher', 'MinecraftLauncher.exe'), path.join(d, 'Minecraft Launcher', 'Content', 'Minecraft.exe')]))
    if (fs.existsSync(f)) { spawn(f, [], { detached: true, stdio: 'ignore' }).unref(); return; }
  throw Object.assign(new Error('Сборка готова, но лаунчер Minecraft не открылся сам. Открой его через «Пуск»'), { code: 'manual' });
}
module.exports = { running, open };
