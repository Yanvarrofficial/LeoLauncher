'use strict';
const test = require('node:test'), ok = require('node:assert/strict'), fs = require('fs'), os = require('os'), path = require('path');
const dec = v => v.stringValue ?? (v.integerValue !== undefined ? +v.integerValue : v.booleanValue ?? (v.arrayValue ? (v.arrayValue.values || []).map(dec) : v.mapValue ? un(v.mapValue) : null)), un = d => Object.fromEntries(Object.entries(d.fields || {}).map(([k, v]) => [k, dec(v)]));
const enc = v => typeof v === 'string' ? { stringValue: v } : typeof v === 'boolean' ? { booleanValue: v } : typeof v === 'number' ? { integerValue: '' + v } : Array.isArray(v) ? { arrayValue: { values: v.map(enc) } } : { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, enc(x)])) } };
const N = 'projects/leopulse-75cc8/databases/(default)/documents/';
/** База с теми же запретами, что в Firebase_rules.txt для friends и gamest. */
function base() {
  const db = new Map(), W = { db, writes: 0, down: false }, U = { masha: 'm'.repeat(28), petya: 'p'.repeat(28), zlo: 'z'.repeat(28) };
  for (const [n, u] of Object.entries(U)) { db.set('people/' + u, { name: n[0].toUpperCase() + n.slice(1), uname: n, seen: 1 }); db.set('unames/' + n, { uid: u }); }
  const may = (me, p, was, now) => {
    const [c, i] = p.split('/');
    if (c === 'gamest') return i === me && (!now || Object.keys(now).every(k => ['at', 'st', 'mc', 'v'].includes(k)) && ['on', 'play'].includes(now.st));
    if (c === 'contacts') return i === me;
    if (c !== 'friends') return false;
    if (!was) return !!now && now.by === me && now.ok === false && now.u.length === 2 && now.u[0] < now.u[1] && i === now.u.join('_') && now.u.includes(me) && Object.keys(now).length === 4;
    if (!was.u.includes(me) || !['', me].includes(was.blk || '')) return false;
    if (!now) return true;
    const ch = ['u', 'by', 'ok', 'at', 'blk'].filter(k => JSON.stringify(was[k]) !== JSON.stringify(now[k]));
    return ch.every(k => ['ok', 'at'].includes(k)) && was.by !== me && !was.blk && now.ok === true || ch.every(k => ['ok', 'at', 'blk'].includes(k)) && now.blk === me && now.ok === false;
  };
  const R = (s, j) => ({ ok: s < 400, status: s, json: async () => j });
  W.fetch = async (url, o) => {
    if (W.down) throw new Error('нет сети');
    const me = o.headers.Authorization?.slice(7), b = o.body && o.body[0] === '{' ? JSON.parse(o.body) : o.body;
    if (url.includes('signInWithPassword')) { const n = b.email.split('@')[0]; return b.password === 'верно' && U[n] ? R(200, { localId: U[n], idToken: U[n], refreshToken: 'r-' + U[n], expiresIn: '3600' }) : R(400, { error: { message: 'INVALID_LOGIN_CREDENTIALS' } }); }
    if (url.includes('securetoken')) { const u = b.match(/refresh_token=r-(\w+)/)?.[1]; return u ? R(200, { id_token: u, refresh_token: 'r-' + u, expires_in: '3600' }) : R(400, {}); }
    if (!me) return R(403, {});
    if (url.endsWith(':batchGet')) return R(200, b.documents.map(n => { const d = db.get(n.replace(N, '')); return d ? { found: { name: n, fields: enc(d).mapValue.fields } } : { missing: n }; }));
    if (url.endsWith(':runQuery')) return R(200, [...db].filter(([k, d]) => k.startsWith('friends/') && d.u.includes(me)).map(([k, d]) => ({ document: { name: N + k, fields: enc(d).mapValue.fields } })));
    if (url.endsWith(':commit')) {
      for (const w of b.writes) { const p = (w.delete || w.update.name).replace(N, ''), was = db.get(p); let now = w.delete ? null : un(w.update); if (now && w.updateMask) now = { ...was, ...now }; if (w.currentDocument?.exists === false && was) return R(409, {}); if (!may(me, p, was, now) && (now || was)) return R(403, {}); W.writes++; if (now) db.set(p, now); else db.delete(p); }
      return R(200, {});
    }
    const d = db.get(decodeURIComponent(url.split('/documents/')[1])); return d ? R(200, { fields: enc(d).mapValue.fields }) : R(404, {});
  };
  return { ...W, W, U };
}
function user(t, B, clock = { t: 1e12 }) { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'lp-')); t.after(() => fs.rmSync(d, { recursive: true, force: true })); const o = { fetch: (...a) => B.W.fetch(...a), file: path.join(d, 'l.dat'), seal: s => Buffer.from(s).reverse(), unseal: b => Buffer.from(b).reverse().toString(), now: () => clock.t, visible: () => clock.show !== false }; const L = require('../core/leo')(o); L.again = () => require('../core/leo')(o); L.file = o.file; return L; }

test('вход, память о входе и выход', async t => {
  const B = base(), L = user(t, B); await ok.rejects(L.login('masha', 'нет'), /Неверный/); ok.equal(L.me(), null); await ok.rejects(L.friends(), e => e.code === 'login');
  ok.deepEqual(await L.login('@Masha', 'верно'), { uid: B.U.masha, name: 'Masha', uname: 'masha', photo: '' }); ok.ok(!fs.readFileSync(L.file, 'utf8').includes('верно'));
  const M = L.again(); ok.equal(M.me().name, 'Masha'); ok.deepEqual((await M.friends()).friends, []); await M.logout(); ok.equal(L.again().me(), null);
});
test('заявка, дружба, статусы', async t => {
  const B = base(), c = { t: 1e12 }, M = user(t, B, c), P = user(t, B, c); await M.login('masha', 'верно'); await P.login('petya', 'верно');
  await ok.rejects(M.ask('@nobody'), /не найден/); await ok.rejects(M.ask('masha'), /ты сам/); ok.equal(await M.ask('@Petya'), 'sent'); await ok.rejects(M.ask('petya'), /уже отправлена/);
  ok.equal((await M.friends(true)).sent[0].name, 'Petya'); ok.equal((await P.friends(true)).asks[0].uname, 'masha');
  await ok.rejects(M.accept(B.U.petya), /Нет доступа/, 'свою заявку не принять'); await P.accept(B.U.masha);
  await P.beat({ st: 'play', mc: '1.21.4', v: '1.1.3' }); let f = (await M.friends(true)).friends[0]; ok.deepEqual([f.state.on, f.state.mc, f.state.mod], [2, '1.21.4', '1.1.3']);
  c.t += 10 * 60e3; ok.equal((await M.friends(true)).friends[0].state.on, 0, 'погас сам'); await new Promise(r => setTimeout(r, 20)); ok.deepEqual(B.db.get('contacts/' + B.U.petya).ids, [B.U.masha]); ok.equal((await M.suggest()).length, 0);
});
test('встречная заявка — сразу друзья', async t => { const B = base(), M = user(t, B), P = user(t, B); await M.login('masha', 'верно'); await P.login('petya', 'верно'); await M.ask('petya'); ok.equal(await P.ask('masha'), 'ok'); ok.equal((await M.friends(true)).friends.length, 1); });
test('блокировка', async t => {
  const B = base(), M = user(t, B), Z = user(t, B); await M.login('masha', 'верно'); await Z.login('zlo', 'верно'); await Z.ask('masha'); await M.block(B.U.zlo); const f = await Z.friends(true); ok.deepEqual([f.friends, f.asks, f.sent, f.blocked], [[], [], [], []]);
  ok.equal(await Z.ask('masha'), 'sent'); ok.equal((await M.friends(true)).asks.length, 0); await ok.rejects(Z.remove(B.U.masha), /Нет доступа/); ok.equal((await M.friends(true)).blocked.length, 1); await M.remove(B.U.zlo); await Z.ask('masha'); ok.equal((await M.friends(true)).asks.length, 1);
});
test('статус пишется редко и прячется', async t => {
  const B = base(), c = { t: 1e12 }, M = user(t, B, c); await M.login('masha', 'верно'); const n = B.W.writes; for (let i = 0; i < 10; i++) { await M.beat({ st: 'on' }); c.t += 60e3; } ok.equal(B.W.writes - n, 3); ok.ok(B.db.has('gamest/' + B.U.masha));
  c.show = false; await M.beat(); ok.ok(!B.db.has('gamest/' + B.U.masha)); const k = B.W.writes; await M.beat(); ok.equal(B.W.writes, k); B.W.down = true; await M.beat({ st: 'play', mc: '1.21', v: '' }); await ok.rejects(M.friends(true), /Нет связи/);
});
