'use strict';
// Вкладка «Друзья».
window.friends = (() => {
  let me = null, D = null, seenAsks = -1, menu = null, last = 0;
  const ava = p => { const s = el('span', { class: 'av', 'aria-hidden': 'true' }); if (p.photo) s.append(el('img', { src: p.photo, alt: '' })); else s.textContent = (p.name || '?').split(/\s+/).map(w => [...w][0] || '').join('').slice(0, 2).toUpperCase(); return s; };
  const when = t => { if (!t) return 'не в сети'; const m = Math.round((Date.now() - t) / 6e4); if (m < 60) return `был(а) ${Math.max(1, m)} мин назад`; const d = new Date(t), h = d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }); return d.toDateString() === new Date().toDateString() ? `был(а) сегодня в ${h}` : 'был(а) ' + d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' }); };
  const btn = (t, f, c = 'small') => el('button', { class: c, type: 'button', onclick: guard(f) }, t);
  const close = () => { menu?.remove(); menu = null; };
  addEventListener('click', e => { if (menu && !e.target.closest('.menu,.dots')) close(); });
  addEventListener('keydown', e => { if (e.key === 'Escape') close(); });

  function row(p, text, ...right) { return el('div', { class: 'who' }, el('div', { class: 'dot s' + (p.state?.on ?? 'x'), }, ava(p)), el('div', {}, el('b', {}, p.name), el('p', {}, text)), el('div', { class: 'btns' }, ...right)); }
  function dots(p) {
    const b = el('button', { class: 'icon calm dots', type: 'button', 'aria-label': `Действия: ${p.name}`, onclick: () => { const mine = menu?.parentNode === b.closest('.who'); close(); if (mine) return;
      menu = el('div', { class: 'menu' }, btn('Удалить из друзей', () => act('unfriend', p, `${p.name} больше не в друзьях`), ''), btn('Заблокировать', () => act('block', p, `${p.name} не сможет слать заявки`), '')); b.closest('.who').append(menu); menu.firstChild.focus(); } }, svg('more'));
    return b;
  }
  async function act(n, p, say) { close(); await ask(n, p.uid); toast(say); await load(true); }

  function draw() {
    $('#login').hidden = !!me; $('#social').hidden = !me; const n = D?.asks.length || 0; $('#badge').hidden = !n; $('#badge').textContent = n;
    if (!me) return;
    $('#meava').replaceChildren(ava(me)); $('#mename').textContent = me.name; $('#meuname').textContent = me.uname ? '@' + me.uname : 'Имя @… задаётся в профиле Leopulse';
    if (!D) return;
    const L = $('#flist'), out = [], part = (t, l, f) => { if (l.length) out.push(el('h2', {}, t), ...l.map(f)); };
    part('Хотят дружить', D.asks, p => row(p, p.uname && '@' + p.uname, btn('Принять', () => act('accept', p, `Теперь вы друзья с ${p.name}`), 'small main'), btn('Нет', () => act('unfriend', p, 'Заявка отклонена'))));
    part('Друзья', D.friends, p => row(p, p.state.on === 2 ? `играет в ${p.state.mc}${p.state.mod ? ' с LeoVisuals ' + p.state.mod : ''}` : p.state.on ? p.state.text : when(p.state.last), dots(p)));
    if (!D.friends.length && !D.asks.length) out.push(el('p', { class: 'empty' }, 'Друзей пока нет. Впиши имя друга или выбери из контактов ниже.'));
    part('Ждут ответа', D.sent, p => row(p, 'Заявка отправлена', btn('Отменить', () => act('unfriend', p, 'Заявка отменена'))));
    part('Из контактов Leopulse', D.more || [], p => row(p, p.uname ? '@' + p.uname : '', btn('В друзья', async () => { await ask('ask', p.uid); toast(`Заявка отправлена: ${p.name}`); await load(true); })));
    part('Заблокированные', D.blocked, p => row(p, '', btn('Разблокировать', () => act('unfriend', p, `${p.name} разблокирован`))));
    close(); const y = $('#friends').scrollTop; L.replaceChildren(...out); $('#friends').scrollTop = y;
  }
  async function load(force) {
    if (!me) return; last = Date.now();
    try {
      const d = await ask('friends', force); me = d.me; const more = D?.more; D = { ...d, more: force || !more ? await ask('suggest').catch(() => []) : more };
      if (seenAsks >= 0 && d.asks.length > seenAsks) { sound.play('knock'); toast(`${d.asks[0].name} хочет дружить`); }
      seenAsks = d.asks.length; $('#ferr').hidden = true;
    } catch (e) { if (e.code === 'login') { me = D = null; } else { $('#ferr').textContent = e.message; $('#ferr').hidden = false; } }
    draw();
  }
  // пока вкладка открыта — раз в минуту, иначе раз в пять: у базы Leopulse есть дневной лимит
  setInterval(() => { if (me && !document.hidden && Date.now() - last > (tab === 'friends' ? 60e3 : 300e3)) load(); }, 10e3);

  $('#login').onsubmit = async e => {
    e.preventDefault(); const b = $('#lgo'), r = $('#lerr'); b.disabled = true; r.className = ''; r.textContent = '';
    try { me = await ask('login', $('#lname').value, $('#lpass').value); $('#lpass').value = ''; sound.play('done'); draw(); await load(true); } catch (x) { r.textContent = x.message; sound.play('no'); } finally { b.disabled = false; }
  };
  $('#lreset').onclick = async () => { const r = $('#lerr'); r.className = ''; try { await ask('reset', $('#lname').value); r.className = 'good'; r.textContent = 'Письмо отправлено. Задай пароль по ссылке в нём и войди здесь'; } catch (x) { r.textContent = x.message; } };
  $('#logout').onclick = guard(async () => { await ask('logout'); me = D = null; seenAsks = -1; draw(); });
  $('#find').onsubmit = e => { e.preventDefault(); guard(async () => { const v = $('#fname').value; if (!v.trim()) return; const r = await ask('ask', v); $('#fname').value = ''; toast(r === 'ok' ? 'Теперь вы друзья' : 'Заявка отправлена'); await load(true); })(); };
  return { async start() { me = await ask('account'); draw(); if (me) await load(); }, async show() { draw(); if (me && Date.now() - last > 15e3) await load(); if (!me) $('#lname').focus(); } };
})();
