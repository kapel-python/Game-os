import { S, bus, rt, commit, trace, online } from '../state.js';
import { h, clear, listTime, dayLabel, fmtHM, sameDay } from '../util.js';
import { icon } from '../icons.js';
import { page, Nav, avatar, searchBar, openSheet, actionSheet, row, group, emptyState } from '../ui/components.js';
import { CONTACTS, contactById, PHOTOS_STATIC } from '../data/phone.js';
import { send, markRead, retry, choose, unreadCount, totalUnread, getChat, contactName } from '../core/engine.js';
import { longPress } from '../gesture.js';
import { sceneURI } from '../data/scene.js';
import { sfx } from '../sfx.js';

export default {
  id: 'messages',
  name: 'Сообщения',
  glyph: 'MessageCircle',
  bg: 'linear-gradient(180deg,#67f27f,#10bf3c)',
  drain: 1,
  badge: totalUnread,
  shortcuts: [{ title: 'Новое сообщение', icon: 'SquarePen', intent: { compose: true } }],

  mount(root, ctx) {
    const nav = new Nav(root);
    let listPage, chatPage = null, chatId = null, query = '', composeSheet = null;
    const rendered = new Set();
    const sortedChats = () =>
      Object.values(S.chats).filter((c) => c.messages.length)
        .sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || b.messages.at(-1).t - a.messages.at(-1).t);

    // ───────── Список чатов
    const listBox = h('div.chat-list');
    function renderList() {
      clear(listBox);
      const q = query.trim().toLowerCase();
      let chats = sortedChats();
      if (q) chats = chats.filter((c) => contactName(c.id).toLowerCase().includes(q) || c.messages.some((m) => (m.text || '').toLowerCase().includes(q)));
      if (!chats.length) return listBox.append(emptyState('MessageCircle', 'Нет сообщений'));
      listBox.append(group(chats.map((c) => chatRow(c))));
    }
    function chatRow(c) {
      const ct = contactById(c.id) || { name: c.id, color: '#8e8e93' };
      const last = c.messages.at(-1);
      const un = unreadCount(c);
      const prev = last.deleted ? 'Сообщение удалено' : last.text || (last.photo ? '📷 Фото' : '');
      return h('div.chat-row.tap', { onClick: () => openChat(c.id) },
        h('i.unread-dot' + (un ? '.on' : '')),
        avatar(ct, 48),
        h('div.cr-txt', {},
          h('div.cr-top', {}, h('b', {}, ct.name), h('span', { html: (c.pinned ? icon('Star', 11, 2.4, 'fill') + ' ' : '') + listTime(last.t) })),
          h('div.cr-prev' + (un ? '.bold' : ''), {}, (last.from === 'me' ? 'Вы: ' : '') + prev)));
    }
    const search = searchBar({ placeholder: 'Поиск', onInput: (v) => { query = v; renderList(); } });
    listPage = page({
      title: 'Сообщения',
      right: h('button.nb-btn.glass-ui.press', { type: 'button', 'aria-label': 'Новое сообщение', html: icon('SquarePen', 20, 2.2), onClick: compose }),
      build(c) { c.append(h('div.pad-x', {}, search), listBox); },
    });
    nav.push(listPage);
    renderList();

    function compose() {
      if (composeSheet) { composeSheet.close(); return; }
      composeSheet = openSheet({
        host: root,
        title: 'Новое сообщение',
        onClose: () => { composeSheet = null; },
        build(body, ctl) {
          let filter = '';
          const contactsBox = h('div');
          const sb = searchBar({
            placeholder: 'Кому: имя или номер',
            onInput: (v) => { filter = v.trim().toLowerCase(); paintContacts(); },
          });
          const paintContacts = () => {
            clear(contactsBox);
            const items = CONTACTS.filter((c) => !c.hidden && !['bank', 'delivery'].includes(c.id) && (!filter || c.name.toLowerCase().includes(filter) || c.phone.includes(filter)));
            contactsBox.append(items.length ? group(items.map((c) =>
              row({
                avatarNode: avatar(c, 38),
                title: c.name,
                sub: c.phone,
                chevron: true,
                onClick: () => {
                  ctl.close();
                  setTimeout(() => openChat(c.id), 160);
                },
              })
            ), { header: 'Контакты' }) : emptyState('CircleUser', 'Контакт не найден'));
          };
          paintContacts();
          body.append(h('div.pad-x', {}, sb), contactsBox);
        },
      });
    }

    // ───────── Диалог
    function openChat(id) {
      if (chatPage && chatId === id) return;
      if (chatPage) nav.popToRoot();
      chatId = id;
      rendered.clear();
      const chat = getChat(id);
      const ct = contactById(id) || { name: id, color: '#8e8e93' };
      const msgsEl = h('div.msgs');
      const choicesEl = h('div.choices');
      const input = h('textarea', { rows: 1, placeholder: 'Сообщение', enterkeyhint: 'send' });
      const sendBtn = h('button.send-btn.press', { type: 'button', 'aria-label': 'Отправить', html: icon('ArrowUp', 20, 3), onClick: submit });
      const composer = h('div.composer', {}, h('div.comp-field.glass-ui', {}, input, sendBtn));
      const status = h('div.chat-offline', { html: icon('WifiOff', 14, 2.4) + ' Нет подключения к сети' });
      chatPage = page({
        title: ct.name,
        large: false,
        fixed: true,
        cls: 'chat-page',
        right: avatar(ct, 36),
        build(c) { c.append(h('div.chat', {}, msgsEl, choicesEl, composer, status)); },
        onShow() { rt.openChat = chatId; markRead(chatId); scrollDown(false); },
        onHide() {},
        onDestroy() { if (rt.openChat === id) rt.openChat = null; chatPage = null; chatId = null; renderList(); },
      });
      input.value = chat.draft || '';
      autosize();
      nav.push(chatPage);
      rt.openChat = id;
      renderMsgs(true);
      markRead(id);
      trace('openChat', { chat: id });

      input.addEventListener('input', () => { chat.draft = input.value; autosize(); sendBtn.classList.toggle('on', !!input.value.trim()); });
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(); } });
      function autosize() { input.style.height = 'auto'; input.style.height = Math.max(36, Math.min(110, input.scrollHeight)) + 'px'; }
      function submit() {
        const t = input.value.trim();
        if (!t) return;
        input.value = '';
        chat.draft = '';
        autosize();
        sendBtn.classList.remove('on');
        send(id, t);
      }
      function scrollDown(smooth = true) {
        requestAnimationFrame(() => msgsEl.scrollTo({ top: msgsEl.scrollHeight, behavior: smooth ? 'smooth' : 'auto' }));
      }
      chatPage._renderMsgs = renderMsgs;

      function renderMsgs(first) {
        if (!chatPage || chatId !== id) return;
        const nearBottom = msgsEl.scrollHeight - msgsEl.scrollTop - msgsEl.clientHeight < 90;
        clear(msgsEl);
        let prevT = 0;
        const msgs = chat.messages;
        msgs.forEach((m, i) => {
          if (!prevT || m.t - prevT > 3 * 3600e3 || !sameDay(m.t, prevT)) msgsEl.append(h('div.msg-day', {}, `${dayLabel(m.t)}, ${fmtHM(m.t)}`));
          prevT = m.t;
          const mine = m.from === 'me';
          const isNew = !rendered.has(m.id) && !first;
          rendered.add(m.id);
          const nextSame = msgs[i + 1] && msgs[i + 1].from === m.from;
          const bubble = h('div.bubble' + (mine ? '.me' : '.them') + (isNew ? '.new' : '') + (nextSame ? '' : '.tail') + (m.deleted ? '.deleted' : ''), {},
            m.deleted ? 'Сообщение удалено' : [
              m.photo ? h('img.b-photo', { src: photoURI(m.photo), alt: '' }) : null,
              m.text ? h('span', {}, m.text) : null,
            ]);
          longPress(bubble, () => msgMenu(m), 480);
          msgsEl.append(bubble);
          if ((mine && i === msgs.length - 1) || (mine && !msgs.slice(i + 1).some((x) => x.from === 'me'))) {
            const label = m.status === 'failed' ? 'Не доставлено · нажмите, чтобы повторить' : m.status === 'read' ? 'Прочитано' : m.status === 'delivered' ? 'Доставлено' : 'Отправлено';
            const st = h('div.msg-status' + (m.status === 'failed' ? '.fail' : ''), {}, label);
            if (m.status === 'failed') st.addEventListener('click', () => { if (retry(id, m.id)) sfx('send'); else ctx.os.toast('Нет подключения к сети', 'WifiOff'); });
            msgsEl.append(st);
          }
        });
        if (rt.typing[id]) msgsEl.append(h('div.bubble.them.tail.typing', {}, h('i'), h('i'), h('i')));
        clear(choicesEl);
        const last = msgs.at(-1);
        if (last && last.choices && !last.answered && last.from !== 'me') {
          last.choices.forEach((c, k) => choicesEl.append(h('button.choice.glass-ui.press', { type: 'button', style: { '--i': k }, onClick: () => { choose(id, last.id, c.id); } }, c.text)));
          choicesEl.classList.add('on');
        } else choicesEl.classList.remove('on');
        status.classList.toggle('on', !online());
        if (first || nearBottom || msgs.at(-1)?.from === 'me') scrollDown(!first);
      }
      function msgMenu(m) {
        if (m.deleted) return;
        actionSheet({
          host: root,
          actions: [
            m.text ? { id: 'copy', label: 'Скопировать', icon: 'Copy' } : null,
            { id: 'del', label: 'Удалить', icon: 'Trash2', style: 'destructive' },
          ].filter(Boolean),
        }).then((r) => {
          if (r === 'copy') { navigator.clipboard?.writeText(m.text); ctx.os.toast('Скопировано', 'Copy'); }
          if (r === 'del') {
            trace('deleteMessage', { chat: id, own: m.from === 'me', text: m.text });
            if (m.from === 'me') { m.deleted = true; m.text = ''; m.photo = null; } else chat.messages.splice(chat.messages.indexOf(m), 1);
            commit('chats');
          }
        });
      }
    }
    function photoURI(id) {
      const p = PHOTOS_STATIC.find((x) => x.id === id);
      return p ? sceneURI(p.kind, p.seed) : '';
    }

    const offs = [
      bus.on('chats', () => { renderList(); chatPage?._renderMsgs?.(); }),
      bus.on('typing', (id) => { if (id === chatId) chatPage?._renderMsgs?.(); }),
      bus.on('connectivity', () => chatPage?._renderMsgs?.()),
    ];

    return {
      onShow({ intent }) {
        if (intent?.chat) openChat(intent.chat);
        else if (intent?.compose) compose();
        if (chatId) { rt.openChat = chatId; markRead(chatId); }
      },
      onHide() {},
      destroy() { offs.forEach((o) => o()); rt.openChat = null; },
    };
  },
};
