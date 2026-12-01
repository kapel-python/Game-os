import { S, commit, trace, phoneNow } from '../state.js';
import { h, clear, uid, fmtMoney, dayLabel, fmtHM, fmtFull, fmtDM, startOfDay, SPR, play } from '../util.js';
import { icon } from '../icons.js';
import { page, Nav, group, row, openSheet, segmented, emptyState, confirmDialog, avatar, actionSheet } from '../ui/components.js';
import { CONTACTS, contactById } from '../data/phone.js';
import { sfx } from '../sfx.js';
import { os } from '../core/os.js';

const CAT = {
  food: ['Utensils', '#ff9f0a', 'Еда'], transport: ['Car', '#0a84ff', 'Транспорт'], shop: ['ShoppingBag', '#ff375f', 'Покупки'],
  sub: ['Repeat', '#bf5af2', 'Подписки'], transfer: ['Send', '#5e5ce6', 'Переводы'], income: ['ArrowDown', '#30d158', 'Доход'], fun: ['Film', '#ff453a', 'Развлечения'],
};

export default {
  id: 'wallet',
  name: 'Банк',
  glyph: 'Wallet',
  bg: 'linear-gradient(180deg,#34363d,#0b0c10)',
  drain: 1,
  shortcuts: [{ title: 'Подписки', icon: 'Repeat', intent: { tab: 1 } }],

  mount(root, ctx) {
    const nav = new Nav(root);
    const B = S.bank;
    let tab = 0, hide = false;
    const body = h('div.bk-body');
    const balance = h('div.card-bal');
    const card = h('div.bk-card', {}, h('div.card-shine'), h('div.card-top', {}, h('b', {}, 'Дебетовая'), h('span', { html: icon('Zap', 18, 2.2) })),
      balance, h('div.card-bot', {}, h('span', {}, `•••• ${B.card.number}`), h('span', {}, B.card.exp), h('b', {}, 'VISA')));
    card.addEventListener('click', () => { hide = !hide; paintBal(); sfx('tick'); });
    const paintBal = () => (balance.textContent = hide ? '••••••' : fmtMoney(B.balance));
    const actions = h('div.bk-actions', {}, ...[['Send', 'Перевести', () => transfer()], ['Plus', 'Пополнить', () => os.toast('Пополнение недоступно в этой версии', 'Plus')], ['Receipt', 'Оплатить', () => os.toast('Платежи недоступны в этой версии', 'Receipt')], ['Ellipsis', 'Ещё', () => os.toast('Скоро', 'Ellipsis')]]
      .map(([ic, l, fn]) => h('button.bk-act.press', { onClick: fn }, h('i.glass-ui', { html: icon(ic, 22, 2) }), h('small', {}, l))));
    const seg = segmented(['Операции', 'Подписки', 'Расходы'], 0, (i) => { tab = i; render(); });

    const main = page({ title: 'Банк', build(c) { c.append(card, actions, h('div.pad-x', {}, seg), body); } });
    nav.push(main);
    paintBal();

    const catIcon = (cat, size = 40) => h('div.tx-ic', { style: { background: (CAT[cat] || CAT.shop)[1], width: `${size}px`, height: `${size}px` }, html: icon((CAT[cat] || CAT.shop)[0], size * 0.5, 2.2) });
    function render() {
      clear(body);
      paintBal();
      if (tab === 0) {
        const days = {};
        [...B.txs].sort((a, b) => b.t - a.t).forEach((t) => (days[startOfDay(t.t)] = days[startOfDay(t.t)] || []).push(t));
        Object.entries(days).forEach(([d, txs]) => {
          const sum = txs.reduce((n, t) => n + t.amount, 0);
          body.append(group(txs.map((t) => row({
            leftNode: catIcon(t.cat), title: t.title, sub: `${(CAT[t.cat] || [])[2] || ''} · ${fmtHM(t.t)}`,
            right: h('div.tx-amt' + (t.amount > 0 ? '.plus' : ''), {}, (t.amount > 0 ? '+' : '') + fmtMoney(t.amount)),
            onClick: () => txDetail(t),
          })), { header: `${dayLabel(+d)}  ·  ${sum > 0 ? '+' : ''}${fmtMoney(sum)}` }));
        });
      } else if (tab === 1) {
        const total = B.subs.reduce((n, s) => n + s.price, 0);
        body.append(h('div.sub-sum.glass-ui', {}, h('span', {}, 'Всего в месяц'), h('b', {}, fmtMoney(total)), h('small', {}, `${B.subs.length} активных подписок`)));
        body.append(B.subs.length ? group(B.subs.map((s) => row({
          leftNode: h('div.tx-ic', { style: { background: s.color }, html: icon(s.icon, 20, 2.2) }), title: s.name, sub: `Следующее списание: ${fmtDM(s.next)}`,
          right: h('div.tx-amt', {}, fmtMoney(s.price)), onClick: () => subDetail(s),
        }))) : emptyState('Repeat', 'Нет подписок'));
      } else {
        const spend = {};
        const from = phoneNow() - 30 * 864e5;
        B.txs.filter((t) => t.amount < 0 && t.t > from).forEach((t) => (spend[t.cat] = (spend[t.cat] || 0) + -t.amount));
        const total = Object.values(spend).reduce((a, b) => a + b, 0);
        const max = Math.max(1, ...Object.values(spend));
        body.append(h('div.sub-sum.glass-ui', {}, h('span', {}, 'Расходы за 30 дней'), h('b', {}, fmtMoney(-total))));
        body.append(group(Object.entries(spend).sort((a, b) => b[1] - a[1]).map(([cat, v]) => h('div.an-row', {}, catIcon(cat, 34), h('div.an-mid', {}, h('div.an-top', {}, h('b', {}, CAT[cat][2]), h('span', {}, fmtMoney(-v))), h('div.an-bar', {}, h('i', { style: { width: `${(v / max) * 100}%`, background: CAT[cat][1] } }))), h('small', {}, `${Math.round((v / total) * 100)}%`)))));
      }
    }

    function txDetail(t) {
      const c = t.to ? contactById(t.to) : null;
      openSheet({
        title: 'Операция', host: root,
        build(b) {
          b.append(
            h('div.tx-hero', {}, catIcon(t.cat, 64), h('h2', {}, t.title), h('div.tx-big' + (t.amount > 0 ? '.plus' : ''), {}, (t.amount > 0 ? '+' : '') + fmtMoney(t.amount))),
            group([
              row({ title: 'Дата и время', detail: fmtFull(t.t) }),
              row({ title: 'Категория', detail: (CAT[t.cat] || [])[2] }),
              c ? row({ title: t.amount > 0 ? 'Отправитель' : 'Получатель', avatarNode: avatar(c, 30), detail: c.name, onClick: () => os.open('messages', { intent: { chat: c.id } }) }) : null,
              row({ title: 'Карта', detail: `•••• ${B.card.number}` }),
              row({ title: 'Номер операции', detail: t.id.toUpperCase() + String(t.t).slice(-6) }),
            ]));
        },
      });
      trace('viewTx', { tx: t.id, title: t.title });
    }
    function subDetail(s) {
      openSheet({
        title: s.name, host: root,
        build(b, ctl) {
          b.append(
            h('div.tx-hero', {}, h('div.tx-ic', { style: { background: s.color, width: '64px', height: '64px' }, html: icon(s.icon, 32, 2) }), h('h2', {}, s.name), h('div.tx-big', {}, fmtMoney(s.price) + ' / мес')),
            group([row({ title: 'Следующее списание', detail: fmtDM(s.next) }), row({ title: 'Карта', detail: `•••• ${B.card.number}` })]),
            group([row({ title: 'Отключить подписку', danger: true, onClick: async () => { if (await confirmDialog({ title: `Отключить «${s.name}»?`, message: 'Доступ сохранится до конца оплаченного периода.', okLabel: 'Отключить', danger: true, host: root })) { B.subs = B.subs.filter((x) => x.id !== s.id); trace('cancelSub', { sub: s.name }); commit(); ctl.close(); render(); os.toast('Подписка отключена', 'Check'); } } })]));
        },
      });
    }
    function transfer() {
      openSheet({
        title: 'Перевод', host: root,
        build(b, ctl) {
          let to = null;
          const amount = h('input.amt-input', { type: 'text', inputmode: 'decimal', placeholder: '0', value: '' });
          const list = h('div');
          const go = h('button.sf-btn.big.press', { onClick: send }, 'Перевести');
          const msg = h('div.amt-err');
          const picks = CONTACTS.filter((c) => !c.hidden && !['bank', 'delivery'].includes(c.id));
          const paint = () => { clear(list); list.append(group(picks.map((c) => row({ avatarNode: avatar(c, 36), title: c.name, sub: c.phone, check: to === c.id, onClick: () => { to = c.id; paint(); } })), { header: 'Кому' })); };
          paint();
          b.append(h('div.amt', {}, amount, h('span', {}, '₽')), msg, list, h('div.pad-x', {}, go));
          setTimeout(() => amount.focus(), 350);
          function send() {
            const v = parseFloat(amount.value.replace(',', '.').replace(/\s/g, ''));
            if (!to) { msg.textContent = 'Выберите получателя'; return; }
            if (!(v > 0)) { msg.textContent = 'Введите сумму'; return; }
            if (v > B.balance) { msg.textContent = 'Недостаточно средств'; sfx('error'); return; }
            const c = contactById(to);
            B.balance = Math.round((B.balance - v) * 100) / 100;
            B.txs.unshift({ id: 't' + uid(), t: phoneNow(), title: `Перевод ${c.name.split(' ')[0]}`, amount: -v, cat: 'transfer', to });
            trace('transfer', { to, amount: v });
            commit();
            sfx('send');
            ctl.close();
            os.toast(`Отправлено ${fmtMoney(v)}`, 'Check');
            render();
          }
        },
      });
    }

    render();
    return { onShow({ intent }) { if (intent?.tab != null) { seg.set(intent.tab); tab = intent.tab; render(); } } };
  },
};
