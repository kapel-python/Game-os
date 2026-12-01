import { S, commit, trace, phoneNow } from '../state.js';
import { h, clear, listTime, fmtDur, SPR, play, uid, dayLabel } from '../util.js';
import { icon } from '../icons.js';
import { page, Nav, avatar, searchBar, group, row, emptyState, segmented } from '../ui/components.js';
import { CONTACTS, contactById, OWNER } from '../data/phone.js';
import { sfx, haptic } from '../sfx.js';
import { online } from '../state.js';
import { os } from '../core/os.js';

const LETTERS = ['', 'ABC', 'DEF', 'GHI', 'JKL', 'MNO', 'PQRS', 'TUV', 'WXYZ'];

export default {
  id: 'phone',
  name: 'Телефон',
  glyph: 'Phone',
  bg: 'linear-gradient(180deg,#5de06f,#16b43c)',
  drain: 1.2,
  badge: () => S.recents.filter((r) => r.dir === 'missed' && !r.seen).length,

  mount(root) {
    const nav = new Nav(root);
    let tab = 'fav', query = '', dialed = '';
    const tabs = [['fav', 'Избранное', 'Star'], ['recent', 'Недавние', 'Clock'], ['contacts', 'Контакты', 'CircleUser'], ['keypad', 'Клавиши', 'Grid']];
    const titles = { fav: 'Избранное', recent: 'Недавние', contacts: 'Контакты', keypad: '' };
    const real = () => CONTACTS.filter((c) => !c.hidden);

    const body = h('div.ph-body');
    const tabbar = h('div.tabbar.glass-ui', {}, ...tabs.map(([id, label, ic]) =>
      h('button.tab.press', { 'data-tab': id, onClick: () => setTab(id) }, h('span', { html: icon(id === 'keypad' ? 'Hash' : ic, 22, 2) }), h('small', {}, label))));
    const main = page({ title: 'Избранное', build(c, pg) { c.append(body); pg.el.append(tabbar); } });
    nav.push(main);
    main.el.classList.add('has-tabbar');

    function setTab(id) {
      tab = id; sfx('tick');
      main.setTitle(titles[id] || 'Клавиши');
      main.el.classList.toggle('no-large', id === 'keypad');
      tabbar.querySelectorAll('.tab').forEach((t) => t.classList.toggle('on', t.dataset.tab === id));
      if (id === 'recent') { S.recents.forEach((r) => (r.seen = true)); commit(); }
      render();
    }

    function render() {
      clear(body);
      body.className = 'ph-body ' + tab;
      body.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: 'ease-out' });
      if (tab === 'fav') {
        const favs = real().filter((c) => c.fav);
        body.append(group(favs.map((c) => row({ avatarNode: avatar(c, 40), title: c.name, sub: 'мобильный', right: h('button.call-mini', { html: icon('Phone', 18, 2.2), onClick: (e) => { e.stopPropagation(); call(c); } }), onClick: () => openContact(c.id) }))));
      } else if (tab === 'recent') {
        if (!S.recents.length) return body.append(emptyState('Clock', 'Нет вызовов'));
        body.append(group(S.recents.map((r) => {
          const c = contactById(r.contact) || { name: r.contact, color: '#888' };
          const miss = r.dir === 'missed';
          const ic = r.dir === 'in' ? 'PhoneIncoming' : r.dir === 'out' ? 'PhoneOutgoing' : 'PhoneMissed';
          return row({ avatarNode: avatar(c, 40), title: h('span', { style: { color: miss ? 'var(--red)' : '' } }, c.name), sub: [r.dir === 'in' ? 'входящий' : r.dir === 'out' ? 'исходящий' : 'пропущенный'], detail: listTime(r.t), right: h('button.call-mini.ghost', { html: icon('Info', 20, 2), onClick: (e) => { e.stopPropagation(); openContact(r.contact); } }), onClick: () => call(c) });
        })));
      } else if (tab === 'contacts') {
        const input = searchBar({ placeholder: 'Поиск', value: query, onInput: (v) => { query = v; list(); } });
        const box = h('div');
        body.append(h('div.pad-x', {}, input), box);
        const list = () => {
          clear(box);
          const q = query.toLowerCase();
          const items = real().filter((c) => !q || c.name.toLowerCase().includes(q) || c.phone.includes(q)).sort((a, b) => a.name.localeCompare(b.name, 'ru'));
          if (!items.length) return box.append(emptyState('Search', 'Ничего не найдено'));
          box.append(h('div.me-card', {}, avatar({ name: OWNER.name, color: '#8e8e93' }, 54), h('div', {}, h('b', {}, OWNER.name), h('span', {}, 'Моя карточка'))));
          let letter = '';
          const rows = [];
          items.forEach((c) => {
            const l = c.name[0].toUpperCase();
            if (l !== letter) { letter = l; rows.push(h('div.letter', {}, l)); }
            rows.push(row({ title: c.name, onClick: () => openContact(c.id) }));
          });
          box.append(h('div.grp-body.flat', {}, rows));
        };
        list();
      } else {
        const num = h('div.dial-num', {}, dialed);
        const upd = () => { num.textContent = dialed; num.style.fontSize = dialed.length > 12 ? '26px' : '38px'; del.style.visibility = dialed ? 'visible' : 'hidden'; };
        const del = h('button.dial-del.press', { html: icon('Delete', 26, 1.8), onClick: () => { dialed = dialed.slice(0, -1); upd(); sfx('tick'); } });
        const key = (k, i) => k === '' ? h('div') : h('button.dial-key.press', { onClick: () => { dialed += k; upd(); sfx('tick'); haptic(5); } }, h('b', {}, k), h('small', {}, k === '0' ? '+' : k === '*' || k === '#' ? '' : LETTERS[k - 1]));
        body.append(h('div.dial', {}, num, h('div.dial-pad', {}, ['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#'].map(key)),
          h('div.dial-bottom', {}, h('span'), h('button.dial-call.press', { html: icon('Phone', 30, 2, 'fill'), onClick: () => { if (!dialed) return; const c = CONTACTS.find((x) => x.phone.replace(/\D/g, '').endsWith(dialed.replace(/\D/g, '')) && dialed.length > 3) || { id: 'dial', name: dialed, phone: dialed, color: '#8e8e93' }; call(c); } }), del)));
        upd();
      }
    }

    function openContact(id) {
      const c = contactById(id);
      if (!c) return;
      const pg = page({
        title: '', large: false,
        build(content) {
          content.append(
            h('div.cd-head', {}, avatar(c, 96), h('h2', {}, c.name)),
            h('div.cd-actions', {},
              ...[['MessageCircle', 'Сообщение', () => os.open('messages', { intent: { chat: c.id } })], ['Phone', 'Позвонить', () => call(c)], ['Video', 'Видео', () => os.toast('FaceTime недоступен в этой версии', 'Video')], ['Mail', 'Почта', () => os.toast(c.email || 'Нет e-mail', 'Mail')]]
                .map(([ic, l, fn]) => h('button.cd-act.glass-ui.press', { onClick: fn }, h('span', { html: icon(ic, 22, 2) }), h('small', {}, l)))),
            group([row({ title: 'мобильный', sub: c.phone, right: h('span', { style: { color: 'var(--accent)' }, html: icon('Phone', 18, 2) }), onClick: () => call(c) })].concat(c.email ? [row({ title: 'e-mail', sub: c.email })] : [])),
            group([row({ title: 'Заметки', sub: c.id === 'unknown' ? 'Неизвестный номер' : '—' })]),
          );
        },
      });
      nav.push(pg);
      trace('openContact', { contact: id });
    }

    function call(c) {
      if (!online() && S.settings.airplane) { os.toast('Авиарежим: вызов невозможен', 'Plane'); return; }
      sfx('tick'); haptic(20);
      trace('call', { contact: c.id, name: c.name });
      const status = h('div.call-status', {}, 'вызов…');
      const timer = h('div.call-timer');
      const end = h('button.call-end.press', { html: icon('PhoneOff', 32, 2, 'fill') });
      const ov = h('div.call', {}, h('div.call-bg'), avatar(c, 110), h('h2', {}, c.name), status, timer, h('div.call-grid', {}, ...['Mic', 'LayoutGrid', 'Volume2'].map((ic) => h('button.call-btn', { html: icon(ic, 26, 2) }))), end);
      root.append(ov);
      play(ov, { opacity: 0, transform: 'scale(1.1)' }, { opacity: 1, transform: 'scale(1)' }, SPR.smooth, { opacity: '', transform: '' });
      let t0 = 0, iv, stop;
      const finish = (dir, dur) => {
        clearInterval(iv); clearTimeout(stop);
        if (c.id !== 'dial') { S.recents.unshift({ id: uid(), contact: c.id, dir, t: phoneNow(), dur, seen: true }); S.recents = S.recents.slice(0, 40); commit(); }
        ov.animate([{ opacity: 1 }, { opacity: 0, transform: 'scale(.96)' }], { duration: 260, fill: 'forwards' }).finished.then(() => ov.remove()).catch(() => ov.remove());
        if (tab === 'recent') render();
      };
      end.addEventListener('click', () => { sfx('error'); finish('out', t0 ? Math.round((Date.now() - t0) / 1000) : 0); });
      stop = setTimeout(() => {
        // демо: часть абонентов отвечает
        const answers = ['anna', 'maxim', 'kira'].includes(c.id);
        if (answers) {
          status.textContent = 'разговор';
          t0 = Date.now();
          iv = setInterval(() => (timer.textContent = fmtDur((Date.now() - t0) / 1000)), 500);
        } else { status.textContent = 'абонент недоступен'; stop = setTimeout(() => finish('out', 0), 1600); }
      }, 3200);
    }

    setTab('fav');
    return {
      onShow({ intent }) {
        if (intent?.contact) { nav.popToRoot(); openContact(intent.contact); }
        if (intent?.dial) { setTab('keypad'); dialed = intent.dial; render(); }
      },
    };
  },
};
