'use strict';
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const svg = n => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); s.innerHTML = ICONS[n]; return s; };
const el = (t, a = {}, ...k) => { const e = document.createElement(t); for (const [n, v] of Object.entries(a)) n.startsWith('on') ? e.addEventListener(n.slice(2), v) : v === true ? e.setAttribute(n, '') : v !== false && v != null && e.setAttribute(n, v); e.append(...k.filter(x => x != null)); return e; };
for (const b of $$('[data-i]')) b.prepend(svg(b.dataset.i));

let S, tab = 'home', busy = false;
const cur = () => S.versions.find(v => v.mc === S.settings.mc);
async function ask(n, ...a) { const r = await leo[n](...a); if (r.error) throw Object.assign(new Error(r.error), { code: r.code }); return r.ok; }
let tt; const toast = s => { const t = $('#toast'); t.textContent = s; t.hidden = false; clearTimeout(tt); tt = setTimeout(() => { t.hidden = true; }, 4500); };
const guard = f => async (...a) => { try { await f(...a); } catch (e) { if (e.code !== 'stop') toast(e.message); } };

function msg(text, bad, label, act) {
  const m = $('#msg'); m.className = text ? 'box' + (bad ? ' bad' : '') : ''; m.replaceChildren(text || '');
  if (label) m.append(el('button', { onclick: act }, label));
}
function look() { document.body.classList.toggle('pixel', S.settings.font === 'pixel'); sound.on = S.settings.sound; }
async function refresh() { S = await ask('state'); draw(); }

function draw() {
  const v = cur(), s = S.settings; look();
  for (const b of $$('[data-font]')) b.setAttribute('aria-checked', String(b.dataset.font === s.font));
  $('#ver').textContent = `бета ${S.app}`;
  $('#versions').replaceChildren(...S.versions.map(x => el('button', { role: 'radio', 'aria-checked': String(x.mc === v.mc), tabindex: x.mc === v.mc ? 0 : -1, 'data-mc': x.mc, onclick: guard(() => choose(x.mc)) }, x.mc, el('small', {}, x.mod ? x.mod : ''))));
  $('#big').textContent = v.mc;
  $('#what').textContent = v.ready ? `LeoVisuals ${v.mod} и Fabric установлены` : `Поставлю Fabric и LeoVisuals${v.shaders ? '' : '. Шейдеров в этой версии пока нет'}`;
  $('#go').textContent = v.ready ? 'Играть' : 'Установить';
  $('#go').hidden = busy; $('#run').hidden = !busy;
  for (const b of $$('#versions button,#back,#fix,#add')) b.disabled = busy;
  for (const b of $$('#tabs button')) b.toggleAttribute('aria-current', b.dataset.tab === tab);
  for (const x of $$('main>section')) x.hidden = x.id !== tab;
  // настройки
  const r = $('#ram'); r.min = 2; r.max = S.ramMax; r.value = s.ram; $('#ramv').textContent = s.ram + ' ГБ'; r.disabled = S.ramMax <= 2;
  $('#ramh').textContent = `В компьютере ${S.ram} ГБ. Для модов обычно хватает 4`;
  for (const c of $$('[data-set]')) c.checked = s[c.dataset.set]; $('#beta').checked = s.channel === 'beta';
  $('#forv').textContent = 'Сборка ' + v.mc; $('#prevt').textContent = v.prev ? `Сейчас ${v.mod}, вернётся ${v.prev}` : 'Прошлой версии пока нет'; $('#back').disabled = busy || !v.prev;
  $('#modsfor').textContent = 'Для сборки ' + v.mc;
}
async function choose(mc) { if (busy) return; S.settings = await ask('set', 'mc', mc); msg(''); draw(); if (tab === 'mods') mods(); }
$('#versions').addEventListener('keydown', guard(async e => {
  const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key]; if (!d) return; e.preventDefault();
  const l = S.versions, i = l.findIndex(v => v.mc === S.settings.mc); await choose(l[(i + d + l.length) % l.length].mc); $('#versions [aria-checked=true]').focus();
}));

// ---------- установка и запуск ----------
async function work(name, done) {
  if (busy) return;
  busy = true; msg(''); step({ text: 'Проверяю…', part: 0 }); draw(); scene.speed(4);
  try { const r = await ask(name, S.settings.mc); busy = false; await refresh(); done(r || {}); sound.play('done'); const l = $('#leo'); l.classList.remove('hop'); void l.offsetWidth; l.classList.add('hop'); }
  catch (e) { busy = false; await refresh(); trouble(e, name, done); }
  finally { scene.speed(1); }
}
function step({ text, part }) { $('#step').textContent = part === 1 && busy && text === 'Готово' ? 'Открываю лаунчер Minecraft…' : text; $('#fill').style.transform = `scaleX(${part})`; $('#track').setAttribute('aria-valuenow', Math.round(part * 100)); }
function trouble(e, name, done) {
  if (e.code !== 'stop') sound.play('no');
  if (e.code === 'stop') return msg('Остановлено. Скачанное сохранилось, продолжу с этого места');
  if (e.code === 'open') return msg('Закрой лаунчер Minecraft: пока он открыт, он не увидит сборку. Проверь и значок возле часов.', false, 'Закрыл, продолжить', () => work(name, done));
  if (e.code === 'official') return msg(e.message + '. Установи его, открой один раз и войди в аккаунт.', true, 'Скачать официальный лаунчер', () => leo.link('minecraft'));
  if (e.code === 'manual') return msg(e.message);
  msg(e.message, true, 'Попробовать ещё раз', () => work(name, done));
}
const played = r => msg((r.to ? `LeoVisuals обновлён: ${r.from} → ${r.to}. ` : r.warn ? r.warn + '. ' : '') + `Лаунчер Minecraft открыт, профиль «LeoLauncher ${S.settings.mc}» уже выбран, нажми там «Играть».`);
$('#go').onclick = () => cur().ready ? work('play', played) : work('prepare', () => msg('Готово, можно играть'));
$('#stop').onclick = () => leo.stop();
leo.on('step', step);
leo.on('fresh', v => { const b = $('#fresh'); b.textContent = `Обновить лаунчер до ${v}`; b.hidden = false; b.onclick = () => leo.update(); });

// ---------- вкладки ----------
for (const b of $$('#tabs button')) b.onclick = guard(async () => { tab = b.dataset.tab; draw(); if (tab === 'mods') await mods(); if (tab === 'news') await news(); if (tab === 'friends') await friends.show(); });

async function mods(list) {
  list ??= await ask('mods', S.settings.mc); const mc = S.settings.mc;
  $('#modlist').replaceChildren(...list.map(m => el('li', { class: m.on ? '' : 'off' }, el('div', {}, el('b', {}, m.name), el('i', {}, m.version), el('p', {}, m.text || m.file)),
    m.own ? el('em', {}, 'нужен сборке') : (() => { const c = el('input', { type: 'checkbox', 'aria-label': `Включить ${m.name}`, onchange: guard(async () => { try { await mods(await ask('toggle', mc, m.file)); } catch (e) { c.checked = m.on; throw e; } }) }); c.checked = m.on; return c; })(),
    m.own ? null : el('button', { class: 'icon', 'aria-label': `Удалить ${m.name}`, title: 'В корзину', onclick: guard(async () => { await mods(await ask('remove', mc, m.file)); toast(`${m.name} в корзине`); }) }, svg('trash')))));
  if (!list.length) $('#modlist').append(el('li', {}, el('div', {}, 'Сборка ещё не установлена. Нажми «Установить» на вкладке «Игра».')));
}
$('#add').onclick = guard(async () => { const r = await ask('add', S.settings.mc); await mods(r.mods); if (r.bad.length) toast('Не моды Fabric: ' + r.bad.join(', ')); });
$('#openmods').onclick = guard(() => ask('folder', S.settings.mc, 'mods'));

/** Описание выпуска: только абзацы и списки, без разметки и ссылок. */
function text(s) {
  const out = []; let ul;
  for (const l of s.split(/\r?\n/)) {
    const t = l.replace(/^#+\s*/, '').replace(/[*_`]{1,3}/g, '').trim(), i = l.match(/^\s*[-*•]\s+(.*)/);
    if (i) { if (!ul) out.push(ul = el('ul')); ul.append(el('li', {}, i[1].replace(/[*_`]{1,3}/g, ''))); } else { ul = null; if (t) out.push(el('p', {}, t)); }
  }
  return out;
}
async function news() {
  const box = $('#newslist'); if (!box.children.length) box.append(el('p', { class: 'empty' }, 'Загружаю…'));
  try {
    const { list, stale } = await ask('news');
    box.replaceChildren(...list.map(r => el('article', {}, el('h2', {}, 'LeoVisuals ' + r.version, r.beta ? el('span', {}, 'бета') : null), el('time', {}, new Date(r.at).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' })), ...text(r.text))));
    if (!list.length) box.append(el('p', { class: 'empty' }, 'Выпусков пока нет')); if (stale) toast('Нет связи, показываю сохранённое');
  } catch (e) { box.replaceChildren(el('p', { class: 'empty' }, e.message)); }
}

// ---------- настройки ----------
const put = guard(async (k, v) => { S.settings = await ask('set', k, v); draw(); });
$('#ram').oninput = e => { $('#ramv').textContent = e.target.value + ' ГБ'; }; $('#ram').onchange = e => put('ram', +e.target.value);
for (const c of $$('[data-set]')) c.onchange = () => put(c.dataset.set, c.checked);
for (const b of $$('[data-font]')) b.onclick = () => put('font', b.dataset.font);
$('#beta').onchange = e => put('channel', e.target.checked ? 'beta' : 'release');
$('#back').onclick = guard(async () => { const r = await ask('rollback', S.settings.mc); await refresh(); toast(`Вернул LeoVisuals ${r.to}`); });
$('#fix').onclick = () => { tab = 'home'; work('repair', () => msg('Сборка проверена и починена')); };
$('#folder').onclick = guard(() => ask('folder', S.settings.mc, 'home')); $('#log').onclick = guard(() => ask('log')); $('#issue').onclick = () => leo.link('issues');
refresh().then(() => friends.start()).catch(e => msg(e.message, true));
