import { S, commit, trace, phoneNow } from '../state.js';
import { h, clear, listTime, uid, relTime, dayLabel, SPR, play } from '../util.js';
import { icon } from '../icons.js';
import { page, Nav, searchBar, group, row, emptyState, actionSheet, confirmDialog } from '../ui/components.js';
import { os } from '../core/os.js';

const FOLDERS = [
  { id: 'all', name: 'Все заметки', ic: 'Folder' },
  { id: 'personal', name: 'Личное', ic: 'Folder' },
  { id: 'passwords', name: 'Пароли', ic: 'Lock' },
  { id: 'trash', name: 'Недавно удалённые', ic: 'Trash2' },
];
const titleOf = (body) => (body.split('\n').find((l) => l.trim()) || 'Новая заметка').trim().slice(0, 60);

export default {
  id: 'notes',
  name: 'Заметки',
  glyph: 'StickyNote',
  bg: 'linear-gradient(180deg,#ffe56f,#ffbf00)',
  fg: '#fff',
  drain: 0.9,
  shortcuts: [{ title: 'Новая заметка', icon: 'SquarePen', intent: { newNote: true } }],

  mount(root, ctx) {
    const nav = new Nav(root);
    let folder = 'all', query = '', editor = null;
    const listBox = h('div.notes-list');
    const chips = h('div.chips');
    const visible = () => {
      const q = query.trim().toLowerCase();
      return S.notes
        .filter((n) => (folder === 'trash' ? n.deleted : !n.deleted && (folder === 'all' || n.folder === folder)))
        .filter((n) => !q || (!n.locked && (n.title + n.body).toLowerCase().includes(q)) || n.title.toLowerCase().includes(q))
        .sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || b.t - a.t);
    };
    function renderChips() {
      clear(chips);
      FOLDERS.forEach((f) => {
        const n = S.notes.filter((x) => (f.id === 'trash' ? x.deleted : !x.deleted && (f.id === 'all' || x.folder === f.id))).length;
        chips.append(h('button.chip.press' + (f.id === folder ? '.on' : ''), { onClick: () => { folder = f.id; render(); } }, h('span', { html: icon(f.ic, 15, 2.2) }), f.name, h('em', {}, n)));
      });
    }
    function render() {
      renderChips();
      clear(listBox);
      const items = visible();
      if (!items.length) return listBox.append(emptyState('StickyNote', folder === 'trash' ? 'Корзина пуста' : 'Нет заметок', folder === 'trash' ? '' : 'Нажмите кнопку внизу, чтобы создать'));
      const pinned = items.filter((n) => n.pinned && folder !== 'trash');
      const rest = items.filter((n) => !pinned.includes(n));
      const mk = (n) => row({
        title: h('span', {}, n.title, n.locked ? h('i.lk', { html: icon('Lock', 13, 2.4) }) : null),
        sub: h('span', {}, h('b', {}, listTime(n.t)), '  ', n.locked ? 'Заметка заблокирована' : n.body.split('\n').slice(1).join(' ').trim().slice(0, 70) || 'Нет дополнительного текста'),
        chevron: false, onClick: () => openNote(n.id),
      });
      if (pinned.length) listBox.append(group(pinned.map(mk), { header: '📌 Закреплённые' }));
      if (rest.length) listBox.append(group(rest.map(mk), { header: pinned.length ? 'Заметки' : null }));
      listBox.append(h('div.notes-count', {}, `${items.length} ${items.length % 10 === 1 && items.length !== 11 ? 'заметка' : [2, 3, 4].includes(items.length % 10) && ![12, 13, 14].includes(items.length) ? 'заметки' : 'заметок'}`));
    }
    const search = searchBar({ placeholder: 'Поиск', onInput: (v) => { query = v; render(); } });
    const main = page({
      title: 'Заметки',
      build(c, pg) {
        c.append(chips, h('div.pad-x', {}, search), listBox);
        pg.el.append(h('button.fab.glass-ui.press', { 'aria-label': 'Новая заметка', html: icon('SquarePen', 24, 2.1), onClick: () => newNote() }));
      },
    });
    nav.push(main);
    render();

    async function openNote(id) {
      const n = S.notes.find((x) => x.id === id);
      if (!n) return;
      if (n.locked) {
        const ok = await os.askPasscode({ title: 'Заметка защищена', sub: 'Введите код-пароль устройства' });
        trace(ok ? 'unlockNote' : 'failNote', { note: id });
        if (!ok) return;
      }
      if (n.deleted) {
        const r = await actionSheet({ title: n.title, actions: [{ id: 'restore', label: 'Восстановить', icon: 'RotateCcw' }, { id: 'purge', label: 'Удалить навсегда', icon: 'Trash2', style: 'destructive' }] });
        if (r === 'restore') { n.deleted = false; trace('restoreNote', { note: id }); commit(); render(); }
        if (r === 'purge') { S.notes.splice(S.notes.indexOf(n), 1); trace('purgeNote', { title: n.title }); commit(); render(); }
        return;
      }
      trace('openNote', { note: id, title: n.title });
      const ta = h('textarea.note-ta', { value: n.body, placeholder: 'Начните писать…', spellcheck: 'false' });
      let touched = false;
      const date = h('div.note-date', {}, `${dayLabel(n.t)}, ${new Date(n.t).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}`);
      ta.addEventListener('input', () => {
        n.body = ta.value;
        n.title = titleOf(ta.value);
        n.t = phoneNow();
        if (!touched) { touched = true; trace('editNote', { note: id }); }
        commit('notes');
        pg.setTitle(n.title);
      });
      const pg = page({
        title: n.title, large: false, cls: 'note-page',
        right: [
          h('button.nb-btn.glass-ui.press', { 'aria-label': 'Ещё', html: icon('Ellipsis', 22, 2.2), onClick: () => menu() }),
        ],
        build(c) { c.append(h('div.note-wrap', {}, date, ta)); },
        onDestroy() { if (!n.body.trim()) { S.notes.splice(S.notes.indexOf(n), 1); commit(); } render(); },
      });
      pg.navbar.querySelector('.nb-title').style.opacity = '0';
      nav.push(pg);
      editor = pg;
      if (!n.body.trim()) setTimeout(() => ta.focus(), 400);
      async function menu() {
        const r = await actionSheet({ actions: [
          { id: 'pin', label: n.pinned ? 'Открепить' : 'Закрепить', icon: 'Star' },
          { id: 'lock', label: n.locked ? 'Снять защиту' : 'Заблокировать', icon: n.locked ? 'LockOpen' : 'Lock' },
          { id: 'copy', label: 'Скопировать текст', icon: 'Copy' },
          { id: 'del', label: 'Удалить', icon: 'Trash2', style: 'destructive' },
        ] });
        if (r === 'pin') { n.pinned = !n.pinned; commit(); }
        if (r === 'lock') { n.locked = !n.locked; trace(n.locked ? 'lockNote' : 'unlockNoteForever', { note: id }); commit(); os.toast(n.locked ? 'Заметка заблокирована' : 'Защита снята', n.locked ? 'Lock' : 'LockOpen'); }
        if (r === 'copy') { navigator.clipboard?.writeText(n.body); os.toast('Скопировано', 'Copy'); }
        if (r === 'del') { n.deleted = true; n.deletedAt = phoneNow(); trace('deleteNote', { note: id, title: n.title }); commit(); nav.pop(); os.toast('Перемещено в «Недавно удалённые»', 'Trash2'); }
      }
    }
    function newNote() {
      const n = { id: uid(), title: 'Новая заметка', body: '', t: phoneNow(), folder: folder === 'passwords' || folder === 'trash' ? 'personal' : folder === 'all' ? 'personal' : folder };
      S.notes.unshift(n);
      commit('notes');
      trace('newNote', { note: n.id });
      openNote(n.id);
    }

    return {
      onShow({ intent }) {
        if (intent?.newNote) { nav.popToRoot(); newNote(); }
        else if (intent?.note) { nav.popToRoot(); openNote(intent.note); }
      },
    };
  },
};
