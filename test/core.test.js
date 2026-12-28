'use strict';
const test = require('node:test'), ok = require('node:assert/strict'), fs = require('fs'), os = require('os'), path = require('path'), http = require('http'), zlib = require('zlib'), crypto = require('crypto');
const sha = (k, b) => crypto.createHash(k).update(b).digest('hex');
/** Маленький jar с одним файлом внутри. */
function jar(id, version, fill = 0) {
  const n = Buffer.from('fabric.mod.json'), d = Buffer.from(JSON.stringify({ id, version, name: 'Мод ' + id })), z = zlib.deflateRawSync(d), junk = crypto.randomBytes(fill);
  const l = Buffer.alloc(30); l.writeUInt32LE(0x04034b50); l.writeUInt16LE(8, 8); l.writeUInt32LE(z.length, 18); l.writeUInt32LE(d.length, 22); l.writeUInt16LE(n.length, 26);
  const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50); c.writeUInt16LE(8, 10); c.writeUInt32LE(z.length, 20); c.writeUInt32LE(d.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(junk.length, 42);
  const a = junk.length + 30 + n.length + z.length, e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50); e.writeUInt16LE(1, 8); e.writeUInt16LE(1, 10); e.writeUInt32LE(46 + n.length, 12); e.writeUInt32LE(a, 16);
  return Buffer.concat([junk, l, n, z, c, n, e]);
}

async function world(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'leo-')), mc = path.join(dir, '.minecraft'), data = path.join(dir, 'data'), F = new Map(), W = { cut: 0, down: new Set(), hits: [], running: false, opened: 0 };
  const srv = http.createServer((q, r) => {
    const u = q.url; W.hits.push(u);
    if ([...W.down].some(d => u.includes(d))) { q.socket.destroy(); return; }
    const b = F.get(decodeURIComponent(u)); if (b === undefined) { r.statusCode = 404; return r.end(); }
    if (!Buffer.isBuffer(b)) { r.setHeader('etag', '"1"'); return r.end(JSON.stringify(b)); }
    const m = q.headers.range?.match(/bytes=(\d+)-/), from = m ? +m[1] : 0; if (from >= b.length) { r.statusCode = 416; return r.end(); }
    const p = b.subarray(from); r.statusCode = m ? 206 : 200; r.setHeader('content-length', p.length);
    // провайдер, который замирает после первых байт
    if (W.cut && p.length > W.cut) { r.write(p.subarray(0, W.cut)); return; }
    r.end(p);
  });
  await new Promise(g => srv.listen(0, '127.0.0.1', g)); const B = 'http://127.0.0.1:' + srv.address().port;
  t.after(() => { srv.closeAllConnections(); srv.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  // все адреса ведут на наш сервер: https://host/путь → /host/путь
  const f = (u, o) => fetch(B + '/' + u.replace('https://', ''), o);
  const net = require('../core/net')(f, { quiet: 400, pause: 5 });
  const make = () => require('../core/game')({ net, dir: data, minecraft: mc, total: 16 * 2 ** 30, sys: { running: async () => W.running, open: async () => { W.opened++; } } });
  const API = 'api.github.com/repos/', rel = [];
  const add = (version, beta, list = ['1.21.4', '1.21.11'], fill = 3000) => { const r = { tag_name: version, prerelease: !!beta, draft: false, published_at: '2026-12-28T00:00:00Z', body: '- Новое', assets: list.map(v => { const b = jar('leovisuals', version, fill), name = `LeoVisuals-${version}-mc${v}.jar`; F.set(`/dl/${name}`, b); return { name, size: b.length, browser_download_url: 'https://dl/' + name, digest: 'sha256:' + sha('sha256', b) }; }) }; rel.unshift(r); F.set(`/${API}Yanvarrofficial/LeoVisuals/releases?per_page=40`, rel); return r; };
  const api = jar('fabric-api', '0.119.4+1.21.4', 9000), an = 'fabric-api-0.119.4+1.21.4.jar', lib = crypto.randomBytes(5000);
  F.set('/api.modrinth.com/v2/project/fabric-api/version?loaders=["fabric"]&game_versions=["1.21.4"]', [{ version_type: 'release', date_published: '2026-01-02', files: [{ primary: true, filename: an, url: 'https://cdn.modrinth.com/' + an, hashes: { sha512: sha('sha512', api) }, size: api.length }] }]);
  F.set('/cdn.modrinth.com/' + an, api); F.set('/github.com/FabricMC/fabric-api/releases/download/0.119.4+1.21.4/' + an, api);
  F.set(`/${API}FabricMC/fabric-api/releases?per_page=100&page=1`, [{ tag_name: '0.119.4+1.21.4', assets: [{ name: an, size: api.length, browser_download_url: 'https://github.com/FabricMC/fabric-api/releases/download/0.119.4+1.21.4/' + an }] }]);
  const loader = v => { F.set('/meta.fabricmc.net/v2/versions/loader/1.21.4', [{ loader: { version: v, stable: true } }]); F.set(`/meta.fabricmc.net/v2/versions/loader/1.21.4/${v}/profile/json`, { id: 'x', inheritsFrom: '1.21.4', libraries: [{ name: 'net.fabricmc:fabric-loader:' + v, url: 'https://maven.fabricmc.net/', sha1: sha('sha1', lib), size: lib.length }] }); F.set(`/maven.fabricmc.net/net/fabricmc/fabric-loader/${v}/fabric-loader-${v}.jar`, lib); };
  loader('0.20.1');
  fs.mkdirSync(mc); const pf = path.join(mc, 'launcher_profiles.json'); fs.writeFileSync(pf, JSON.stringify({ profiles: { my: { name: 'Моя', lastVersionId: 'latest-release' } }, settings: { a: 1 }, version: 3 })); fs.writeFileSync(path.join(mc, 'options.txt'), 'lang:ru_ru');
  const mods = () => fs.readdirSync(path.join(data, 'instances', '1.21.4', 'mods')).sort();
  return { W, F, add, loader, make, pf, mc, data, mods, an };
}

test('установка с нуля и запуск', async t => {
  const w = await world(t); w.add('1.0.2'); w.add('1.1.3', true, ['1.21.4']); const g = w.make(), steps = [];
  ok.equal(g.state().versions.find(v => v.mc === '1.21.4').ready, false);
  await g.prepare('1.21.4', s => steps.push(s.part));
  ok.deepEqual(w.mods(), ['LeoVisuals-1.0.2-mc1.21.4.jar', w.an]); ok.equal(g.state().versions[1].ready, true); ok.equal(steps.at(-1), 1); ok.ok(steps.every((x, i) => !i || x >= steps[i - 1] - 1e-9), 'полоса не идёт назад');
  ok.equal(fs.readFileSync(path.join(w.data, 'instances', '1.21.4', 'options.txt'), 'utf8'), 'lang:ru_ru'); ok.ok(fs.existsSync(path.join(w.mc, 'libraries/net/fabricmc/fabric-loader/0.20.1/fabric-loader-0.20.1.jar')));
  await g.play('1.21.4'); const j = JSON.parse(fs.readFileSync(w.pf)); ok.equal(j.profiles.my.name, 'Моя'); ok.deepEqual(j.settings, { a: 1 }); const p = j.profiles['leolauncher-1.21.4']; ok.equal(p.lastVersionId, 'fabric-loader-0.20.1-1.21.4'); ok.match(p.javaArgs, /^-Xmx4G /); ok.equal(w.W.opened, 1);
});
test('обновление, возврат и беты', async t => {
  const w = await world(t); w.add('1.0.2'); const g = w.make(); await g.prepare('1.21.4');
  w.add('1.0.3'); w.F.set('/x', []); const r = await g.play('1.21.4'); ok.deepEqual(r, { from: '1.0.2', to: '1.0.3' }); ok.equal(w.mods()[0], 'LeoVisuals-1.0.3-mc1.21.4.jar'); ok.equal(g.state().versions[1].prev, '1.0.2');
  g.rollback('1.21.4'); ok.equal(w.mods()[0], 'LeoVisuals-1.0.2-mc1.21.4.jar'); ok.equal(await g.play('1.21.4'), null); ok.equal(w.mods()[0], 'LeoVisuals-1.0.2-mc1.21.4.jar', 'отвергнутую не ставим снова');
  w.add('1.0.4'); ok.deepEqual(await g.play('1.21.4'), { from: '1.0.2', to: '1.0.4' });
  w.add('1.1.0', true); ok.equal(await g.play('1.21.4'), null); g.set('channel', 'beta'); ok.equal((await g.play('1.21.4')).to, '1.1.0');
  g.set('auto', false); w.add('1.2.0', true); ok.equal(await g.play('1.21.4'), null); ok.equal(w.mods().filter(f => f.startsWith('Leo')).length, 1);
});
test('связь замирает каждые 2 КБ', async t => { const w = await world(t); w.add('1.0.2', false, ['1.21.4'], 9000); w.W.cut = 2048; const g = w.make(); await g.prepare('1.21.4'); ok.equal(w.mods().length, 2); });
test('Modrinth недоступен — берём с GitHub', async t => { const w = await world(t); w.add('1.0.2'); w.W.down.add('modrinth.com'); const g = w.make(); await g.prepare('1.21.4'); ok.ok(w.mods().includes(w.an)); });
test('без интернета играет то, что стоит', async t => { const w = await world(t); w.add('1.0.2'); const g = w.make(); await g.prepare('1.21.4'); w.W.down.add('/'); const r = await g.play('1.21.4'); ok.match(r.warn, /обновления/); ok.equal(w.W.opened, 1); });
test('без интернета в первый раз — понятная ошибка', async t => { const w = await world(t); w.W.down.add('/'); await ok.rejects(w.make().prepare('1.21.4'), /не отвечает/); });
test('подменённый файл не ставится', async t => { const w = await world(t); w.add('1.0.2'); w.F.set('/dl/LeoVisuals-1.0.2-mc1.21.4.jar', Buffer.alloc(w.F.get('/dl/LeoVisuals-1.0.2-mc1.21.4.jar').length, 7)); await ok.rejects(w.make().prepare('1.21.4'), /повреждённым/); ok.deepEqual(w.mods(), []); });
test('открытый лаунчер и нет лаунчера', async t => { const w = await world(t); w.add('1.0.2'); const g = w.make(); w.W.running = true; const a = fs.readFileSync(w.pf, 'utf8'); await ok.rejects(g.play('1.21.4'), e => e.code === 'open'); ok.equal(fs.readFileSync(w.pf, 'utf8'), a); fs.rmSync(w.pf); await ok.rejects(g.play('1.21.4'), e => e.code === 'official'); });
test('отмена и продолжение', async t => { const w = await world(t); w.add('1.0.2', false, ['1.21.4'], 200000); w.W.cut = 60000; const g = w.make(), c = new AbortController(); await ok.rejects(g.prepare('1.21.4', s => { if (s.part > .05) c.abort(Object.assign(new Error('стоп'), { code: 'stop' })); }, c.signal), e => e.code === 'stop'); const p = fs.readdirSync(path.join(w.data, 'files')); ok.ok(p[0].endsWith('.part')); w.W.cut = 0; await g.prepare('1.21.4'); ok.equal(w.mods().length, 2); });
test('список модов', async t => {
  const w = await world(t); w.add('1.0.2'); const g = w.make(); await g.prepare('1.21.4'); const f = path.join(w.data, 'sodium.jar'), x = path.join(w.data, 'не мод.jar'); fs.writeFileSync(f, jar('sodium', '0.6')); fs.writeFileSync(x, 'привет');
  const r = g.add('1.21.4', [f, x]); ok.deepEqual(r.bad, ['не мод.jar']); ok.equal(r.mods.length, 3); ok.equal(r.mods[2].name, 'Мод sodium'); ok.equal(g.toggle('1.21.4', 'sodium.jar')[2].on, false); ok.equal(g.toggle('1.21.4', 'sodium.jar.disabled')[2].on, true);
  ok.throws(() => g.toggle('1.21.4', '../leo.json')); ok.throws(() => g.toggle('1.21.4', '..\\x.jar')); ok.throws(() => g.toggle('1.21.4', w.an)); await g.repair('1.21.4'); ok.equal(w.mods().length, 3);
});
test('настройки не ломаются', async t => { const w = await world(t), g = w.make(); ok.equal(g.set('ram', 999).ram, 14); ok.equal(g.set('mc', '9.9').mc, '1.21.4'); ok.equal(g.set('чужое', 1)['чужое'], undefined); fs.writeFileSync(path.join(w.data, 'settings.json'), '{{'); ok.equal(g.settings().ram, 4); });
