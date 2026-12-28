'use strict';
// Аккаунт Leopulse: вход, друзья и статусы. Та же база и те же правила доступа, что у сайта.
const fs = require('fs'), path = require('path');

// Ключ Firebase не секретный: он есть на странице сайта, доступ решают правила базы
const KEY = 'AIzaSyCKogbG05pE8sA7xPc2A-DwaS-ryszkF9g', DB = 'projects/leopulse-75cc8/databases/(default)/documents';
const FS = 'https://firestore.googleapis.com/v1/' + DB, AUTH = 'https://identitytoolkit.googleapis.com/v1/accounts:';
const PHOTO = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/, UID = /^[A-Za-z0-9_-]{1,128}$/;
/** Статус живёт чуть дольше, чем промежуток между отметками. Если лаунчер закрыли силой, он сам станет «не в сети». */
const BEAT = 4 * 60e3, ALIVE = 9 * 60e3;

class Fail extends Error { constructor(m, code) { super(m); this.code = code; } }

const enc = v => typeof v === 'string' ? { stringValue: v } : typeof v === 'boolean' ? { booleanValue: v } : typeof v === 'number' ? { integerValue: String(Math.round(v)) } : Array.isArray(v) ? { arrayValue: { values: v.map(enc) } } : v && typeof v === 'object' ? { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, enc(x)])) } } : { nullValue: null };
const dec = v => 'stringValue' in v ? v.stringValue : 'integerValue' in v ? +v.integerValue : 'doubleValue' in v ? v.doubleValue : 'booleanValue' in v ? v.booleanValue : v.mapValue ? fields(v.mapValue) : v.arrayValue ? (v.arrayValue.values || []).map(dec) : null;
const fields = d => Object.fromEntries(Object.entries(d.fields || {}).map(([k, v]) => [k, dec(v)]));
const id = d => d.name.slice(d.name.lastIndexOf('/') + 1), str = (v, n) => typeof v === 'string' ? v.slice(0, n) : '';
const pair = (a, b) => [a, b].sort().join('_');

module.exports = function leo({ fetch, file, seal, unseal, now = Date.now, visible = () => true }) {
  let A = null, token = '', until = 0, asking = null;
  const people = new Map();
  let status = { st: 'on' }, beatAt = 0, beatKey = '';

  // ---------- хранение входа ----------
  try { A = JSON.parse(unseal(fs.readFileSync(file))); if (!A.refresh || !A.uid) A = null; } catch { /* ещё не входили */ }
  function save() { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, seal(JSON.stringify(A))); }
  function forget() { A = null; token = ''; until = 0; people.clear(); beatAt = 0; beatKey = ''; try { fs.rmSync(file, { force: true }); } catch { /* перезапишется при входе */ } }
  const me = () => A && { uid: A.uid, name: A.name, uname: A.uname, photo: A.photo || '' };
  const need = () => { if (!A) throw new Fail('Сначала войди в Leopulse', 'login'); return A.uid; };

  // ---------- запросы ----------
  async function http(url, body, auth, method) {
    const c = new AbortController(), t = setTimeout(() => c.abort(), 15000);
    try {
      const form = typeof body === 'string';
      const r = await fetch(url, { method: method || (body ? 'POST' : 'GET'), signal: c.signal, cache: 'no-store', headers: { ...(body ? { 'Content-Type': form ? 'application/x-www-form-urlencoded' : 'application/json' } : {}), ...(auth ? { Authorization: 'Bearer ' + auth } : {}) }, body: form ? body : body ? JSON.stringify(body) : undefined });
      let j = null; try { j = await r.json(); } catch { /* пустой ответ */ }
      return { ok: r.ok, status: r.status, j, err: String(j?.error?.message || j?.[0]?.error?.message || '') };
    } catch { throw new Fail('Нет связи с Leopulse. Проверь интернет', 'net'); }
    finally { clearTimeout(t); }
  }
  async function pass() {
    need();
    if (now() < until - 60e3) return token;
    return asking ||= (async () => {
      try {
        const r = await http('https://securetoken.googleapis.com/v1/token?key=' + KEY, 'grant_type=refresh_token&refresh_token=' + encodeURIComponent(A.refresh));
        if (r.status === 400) { forget(); throw new Fail('Вход устарел. Войди заново', 'login'); }
        if (!r.ok) throw new Fail('Leopulse сейчас не отвечает', 'net');
        token = r.j.id_token; until = now() + r.j.expires_in * 1000; A.refresh = r.j.refresh_token; save();
        return token;
      } finally { asking = null; }
    })();
  }
  async function base(url, body, method) {
    const r = await http(url, body, await pass(), method);
    if (r.ok || r.status === 404) return r;
    if (r.status === 403) throw new Fail('Нет доступа. Возможно, в Firebase ещё старые правила', 'rules');
    if (r.status === 409) throw new Fail('Уже сделано. Обнови список', 'twice');
    if (r.status === 429) throw new Fail('У Leopulse закончился дневной лимит базы', 'limit');
    throw new Fail('Leopulse ответил ошибкой ' + r.status);
  }
  async function doc(p) { const r = await base(FS + '/' + p); return r.ok ? fields(r.j) : null; }
  async function many(col, ids, mask) {
    const out = new Map(); ids = [...new Set(ids)].filter(i => UID.test(i));
    for (let i = 0; i < ids.length; i += 100) {
      const r = await base(FS + ':batchGet', { documents: ids.slice(i, i + 100).map(x => `${DB}/${col}/${x}`), ...(mask ? { mask: { fieldPaths: mask } } : {}) });
      for (const x of r.j || []) if (x.found) out.set(id(x.found), fields(x.found));
    }
    return out;
  }
  const commit = writes => base(FS + ':commit', { writes });
  const put = (p, data, { mask, exists } = {}) => ({ update: { name: `${DB}/${p}`, fields: enc(data).mapValue.fields }, ...(mask ? { updateMask: { fieldPaths: mask } } : {}), ...(exists === undefined ? {} : { currentDocument: { exists } }) });
  const del = p => ({ delete: `${DB}/${p}` });

  // ---------- вход ----------
  async function login(who, word) {
    let w = String(who || '').trim().toLowerCase().replace(/^@/, '');
    if (!w || !word) throw new Fail('Впиши логин и пароль');
    if (!w.includes('@')) { if (!/^[a-z0-9_]{3,24}$/.test(w)) throw new Fail('Впиши почту или логин'); w += '@users.leopulse.app'; }
    const r = await http(AUTH + 'signInWithPassword?key=' + KEY, { email: w, password: String(word), returnSecureToken: true });
    if (!r.ok) throw new Fail(/INVALID|NOT_FOUND/.test(r.err) ? 'Неверный логин или пароль' : /TOO_MANY/.test(r.err) ? 'Слишком много попыток. Подожди немного' : /DISABLED/.test(r.err) ? 'Этот аккаунт отключён' : 'Leopulse сейчас не отвечает');
    A = { uid: r.j.localId, refresh: r.j.refreshToken, name: w.split('@')[0], uname: '', photo: '' }; token = r.j.idToken; until = now() + r.j.expiresIn * 1000;
    try { await mine(); } catch (e) { forget(); throw e; }
    return me();
  }
  async function mine() {
    const p = await doc('people/' + need());
    if (p) { A.name = str(p.name, 40) || A.name; A.uname = str(p.uname, 24); A.photo = photo(p, true); }
    save(); return me();
  }
  /** Кто входил через Google, задаёт себе пароль по письму. */
  async function reset(mail) {
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(mail || '').trim())) throw new Fail('Впиши почту, с которой входишь в Leopulse');
    const r = await http(AUTH + 'sendOobCode?key=' + KEY, { requestType: 'PASSWORD_RESET', email: mail.trim() });
    if (!r.ok) throw new Fail('Письмо не отправилось. Проверь почту');
  }
  async function logout() { if (A) try { await commit([del('gamest/' + A.uid)]); } catch { /* сам погаснет */ } forget(); }

  // ---------- люди ----------
  const photo = (p, own) => (own || p.priv?.photo !== 'none') && typeof p.photo === 'string' && p.photo.length < 400000 && PHOTO.test(p.photo) ? p.photo : '';
  async function who(ids) {
    const old = ids.filter(i => !(people.get(i)?.till > now()));
    if (old.length) { const m = await many('people', old, ['name', 'uname', 'photo', 'priv', 'seen']); for (const i of old) { const p = m.get(i) || {}; people.set(i, { till: now() + 30 * 60e3, name: str(p.name, 40) || 'Без имени', uname: str(p.uname, 24), photo: photo(p), hid: p.priv?.seen === 'none' }); } }
  }
  const card = i => { const p = people.get(i) || {}; return { uid: i, name: p.name || 'Без имени', uname: p.uname || '', photo: p.photo || '' }; };

  let list = [], listAt = 0;
  async function pairs(force) {
    const u = need(); if (!force && now() - listAt < 60e3) return list;
    const r = await base(FS + ':runQuery', { structuredQuery: { from: [{ collectionId: 'friends' }], where: { fieldFilter: { field: { fieldPath: 'u' }, op: 'ARRAY_CONTAINS', value: enc(u) } }, limit: 300 } });
    list = (Array.isArray(r.j) ? r.j : []).filter(x => x.document).map(x => ({ id: id(x.document), ...fields(x.document) })).map(x => ({ ...x, peer: (x.u || []).find(i => i !== u) })).filter(x => x.peer && UID.test(x.peer));
    listAt = now(); return list;
  }

  /** Всё для вкладки «Друзья». */
  async function friends(force) {
    const u = need(), l = await pairs(force), ok = l.filter(x => x.ok && !x.blk);
    await who(l.map(x => x.peer));
    const [g, s] = await Promise.all([many('gamest', ok.map(x => x.peer)), many('presence', ok.map(x => x.peer))]), t = now();
    const state = i => {
      const a = g.get(i), b = s.get(i), hid = people.get(i)?.hid;
      if (a && t - a.at < ALIVE) return a.st === 'play' ? { on: 2, text: 'играет', mc: str(a.mc, 12), mod: str(a.v, 12) } : { on: 1, text: 'в лаунчере' };
      if (!hid && b && t - b.updatedAt < 70e3) return { on: 1, text: 'в Leopulse' };
      return { on: 0, text: 'не в сети', last: hid ? 0 : Math.max(b?.last || 0, a?.at || 0) };
    };
    return { me: me(),
      friends: ok.map(x => ({ ...card(x.peer), state: state(x.peer) })).sort((a, b) => b.state.on - a.state.on || a.name.localeCompare(b.name)),
      asks: l.filter(x => !x.ok && !x.blk && x.by !== u).map(x => card(x.peer)), sent: l.filter(x => !x.ok && !x.blk && x.by === u).map(x => card(x.peer)), blocked: l.filter(x => x.blk === u).map(x => card(x.peer)) };
  }

  /** Люди из контактов Leopulse, кого ещё нет в друзьях. */
  async function suggest() {
    const u = need(), c = await doc('contacts/' + u), busy = new Set((await pairs()).map(x => x.peer));
    const l = (Array.isArray(c?.ids) ? c.ids : []).filter(i => typeof i === 'string' && UID.test(i) && i !== u && i !== 'leo-ai' && i !== 'system' && !busy.has(i)).slice(-60);
    await who(l); return l.map(card).filter(p => p.name !== 'Без имени');
  }
  /** Новый друг виден и на сайте, в контактах. */
  async function contact(i) {
    const u = need();
    try { const c = await doc('contacts/' + u), l = Array.isArray(c?.ids) ? c.ids : []; if (!l.includes(i)) await commit([put('contacts/' + u, { ids: [...l, i].slice(-500) })]); } catch { /* друзьями это не мешает быть */ }
  }

  async function ask(x) {
    const u = need(); let peer = String(x || '').trim();
    if (!(peer.length >= 20 && UID.test(peer))) {
      const n = peer.replace(/^@/, '').toLowerCase();
      if (!/^[a-z0-9_]{3,24}$/.test(n)) throw new Fail('Имя выглядит так: @masha');
      peer = (await doc('unames/' + n))?.uid; if (!peer) throw new Fail(`@${n} не найден. Проверь имя в профиле Leopulse`);
    }
    if (peer === u) throw new Fail('Это ты сам');
    const was = (await pairs(true)).find(p => p.peer === peer);
    if (was?.blk === u) throw new Fail('Ты заблокировал этого человека. Сначала разблокируй');
    // о блокировке с той стороны не рассказываем
    if (was?.blk) return 'sent';
    if (was?.ok) throw new Fail('Вы уже друзья');
    if (was) { if (was.by === u) throw new Fail('Заявка уже отправлена'); await accept(peer); return 'ok'; }
    await commit([put('friends/' + pair(u, peer), { u: [u, peer].sort(), by: u, ok: false, at: now() }, { exists: false })]);
    listAt = 0; contact(peer); return 'sent';
  }
  async function accept(peer) { await commit([put('friends/' + pair(need(), peer), { ok: true, at: now() }, { mask: ['ok', 'at'], exists: true })]); listAt = 0; contact(peer); }
  async function remove(peer) { await commit([del('friends/' + pair(need(), peer))]); listAt = 0; }
  async function block(peer) { await commit([put('friends/' + pair(need(), peer), { ok: false, blk: A.uid, at: now() }, { mask: ['ok', 'blk', 'at'], exists: true })]); listAt = 0; }

  // ---------- мой статус ----------
  /** Пишем в базу, только когда что-то изменилось или отметка скоро устареет. */
  async function beat(s) {
    if (s) status = s; if (!A) return;
    const show = visible(), k = show ? JSON.stringify(status) : 'hid';
    if (k === beatKey && (!show || now() - beatAt < BEAT)) return;
    const was = [beatKey, beatAt]; beatKey = k; beatAt = now();
    try { await commit([show ? put('gamest/' + A.uid, { at: now(), ...status }) : del('gamest/' + A.uid)]); } catch { [beatKey, beatAt] = was; }
  }
  async function bye() { if (A && visible() && beatAt) try { await commit([del('gamest/' + A.uid)]); } catch { /* сам погаснет */ } }

  const ok = f => (p, ...a) => { if (!UID.test(String(p))) throw new Fail('Нет такого человека'); return f(p, ...a); };
  return { me, login, reset, logout, mine, friends, suggest, ask, accept: ok(accept), remove: ok(remove), block: ok(block), beat, bye, Fail, pair };
};
