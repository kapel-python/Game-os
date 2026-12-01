import { S, bus, commit, resetAll } from '../state.js';
import { h, clear, fmtHM, fmtFull } from '../util.js';
import { icon } from '../icons.js';
import { page, Nav, group, row, toggle, slider, segmented, promptDialog, confirmDialog, avatar } from '../ui/components.js';
import { OWNER } from '../data/phone.js';
import { os } from '../core/os.js';
import { applyTheme, WALLPAPERS, displayBatteryPct } from '../core/system.js';
import { setConn } from '../core/shade.js';
import { SCENARIO } from '../data/scenario.js';
import { sfx } from '../sfx.js';

export default {
  id: 'settings',
  name: 'Настройки',
  glyph: 'Settings',
  bg: 'linear-gradient(180deg,#a3a3aa,#5d5d65)',
  drain: 1,

  mount(root) {
    const nav = new Nav(root);
    const st = S.settings;
    const set = (k, v) => { st[k] = v; commit('settings'); applyTheme(); };
    const conn = (k) => (st.airplane ? false : st[k]);
    let rootBody;

    const main = page({
      title: 'Настройки',
      build(c) {
        rootBody = c;
        build();
      },
    });
    nav.push(main);

    function build() {
      clear(rootBody);
      const A = (ic, bg, title, extra = {}) => row({ ic, bg, title, chevron: true, ...extra });
      rootBody.append(
        h('div.pad-x', {}, h('button.prof.glass-ui.press', { type: 'button', onClick: () => about() }, avatar({ name: OWNER.name, color: '#8e8e93' }, 60), h('div', {}, h('b', {}, OWNER.fullName), h('span', {}, S.battery.eternal ? 'Подписка Plus активна ⚡' : 'Аккаунт, облако и покупки')), h('i', { html: icon('ChevronRight', 18, 2.4) }))),
        group([
          row({ ic: 'Plane', bg: '#ff9f0a', title: 'Авиарежим', right: toggle(st.airplane, () => { setConn('airplane'); build(); }) }),
          A('Wifi', '#0a84ff', 'Wi-Fi', { detail: conn('wifi') ? 'Home-5G' : 'Выкл.', onClick: wifi }),
          row({ ic: 'Bluetooth', bg: '#0a84ff', title: 'Bluetooth', right: toggle(conn('bluetooth'), () => { setConn('bluetooth'); build(); }) }),
          row({ ic: 'Signal', bg: '#30d158', title: 'Сотовая связь', right: toggle(conn('cellular'), () => { setConn('cellular'); build(); }) }),
        ]),
        group([
          A('Bell', '#ff3b30', 'Уведомления', { onClick: notifs }),
          A('Volume2', '#ff2d55', 'Звуки и тактильные сигналы', { onClick: sounds }),
          row({ ic: 'Moon', bg: '#5e5ce6', title: 'Не беспокоить', right: toggle(st.dnd, (v) => set('dnd', v)) }),
        ]),
        group([
          A('Settings', '#8e8e93', 'Основные', { onClick: general }),
          A('Sun', '#0a84ff', 'Экран и яркость', { onClick: display }),
          A('Brush', '#34aadc', 'Обои', { onClick: wallpaper }),
          A('Battery', '#30d158', 'Аккумулятор', { detail: `${displayBatteryPct(S.battery.level)}%`, onClick: battery }),
          A('Fingerprint', '#30d158', 'Код-пароль', { onClick: passcode }),
        ]),
        group([A('Wrench', '#636366', 'Режим разработчика', { detail: 'Бета', onClick: dev })], { footer: 'Служебные инструменты для отладки: состояние мира, журнал следов, ускорение батареи, сброс.' }),
        h('div.set-foot', {}, 'Разблокирован OS 1.0'),
      );
    }

    const sub = (title, fn) => { const pg = page({ title, large: false, build: (c, p) => fn(c, p) }); nav.push(pg); return pg; };

    function wifi() {
      sub('Wi-Fi', (c) => {
        const body = h('div');
        const paint = () => {
          clear(body);
          body.append(group([row({ title: 'Wi-Fi', right: toggle(conn('wifi'), () => { setConn('wifi'); paint(); build(); }) })]));
          if (conn('wifi')) body.append(group([row({ title: 'Home-5G', check: true, right: h('span', { html: icon('Lock', 15, 2.2) }) }), row({ title: 'Keenetic-8421', right: h('span', { html: icon('Lock', 15, 2.2) }) }), row({ title: 'Guest' }), row({ title: 'FreeWiFi_Cafe' })], { header: 'Сети' }));
        };
        paint();
        c.append(body);
      });
    }
    function notifs() {
      sub('Уведомления', (c) => {
        c.append(group([row({ title: 'Баннеры', right: toggle(st.banners, (v) => set('banners', v)) }), row({ title: 'Не беспокоить', right: toggle(st.dnd, (v) => set('dnd', v)) })], { footer: 'В режиме «Не беспокоить» уведомления приходят беззвучно и без баннеров — они ждут в Центре уведомлений.' }),
          group(os.appList.map((a) => row({ leftNode: h('div.app-icon.sm', { style: { background: a.bg, width: '29px', height: '29px', color: a.fg || '#fff' }, html: icon(a.glyph, 17, 2) }), title: a.name, detail: 'Баннеры, звуки' })), { header: 'Уведомления приложений' }));
      });
    }
    function sounds() {
      sub('Звуки', (c) => {
        const vol = slider({ value: st.volume, onChange: (v) => { st.volume = v; commit(); } });
        vol.addEventListener('pointerup', () => sfx('notify'));
        c.append(group([h('div.row.sl-row', {}, h('span', { html: icon('Volume2', 18, 2) }), vol)], { header: 'Громкость' }),
          group([row({ title: 'Системные звуки', right: toggle(st.sounds, (v) => set('sounds', v)) }), row({ title: 'Тактильные сигналы', right: toggle(st.haptics, (v) => set('haptics', v)) })]),
          group([row({ title: 'Проверить звук уведомления', chevron: true, onClick: () => sfx('notify') }), row({ title: 'Проверить звук зарядки', chevron: true, onClick: () => sfx('charge') })]));
      });
    }
    function display() {
      sub('Экран и яркость', (c) => {
        const bri = slider({ value: (st.brightness - 0.15) / 0.85, onChange: (v) => { st.brightness = 0.15 + 0.85 * v; applyTheme(); commit(); } });
        const lock = [['1 минута', 60], ['2 минуты', 120], ['5 минут', 300], ['Никогда', 0]];
        c.append(
          group([h('div.theme-pick', {}, ...[['Светлое', false], ['Тёмное', true]].map(([n, v]) => h('button.tp' + (st.dark === v ? '.on' : ''), { type: 'button', onClick: (e) => { set('dark', v); c.querySelectorAll('.tp').forEach((x) => x.classList.remove('on')); e.currentTarget.classList.add('on'); } }, h('div.tp-prev' + (v ? '.dk' : ''), {}, h('i'), h('i'), h('i')), h('span', {}, n))))], { header: 'Оформление' }),
          group([h('div.row.sl-row', {}, h('span', { html: icon('Sun', 16, 2) }), bri, h('span', { html: icon('Sun', 22, 2) }))], { header: 'Яркость' }),
          group([row({ title: 'Крупный текст', right: toggle(st.textBig, (v) => set('textBig', v)) })]),
          group(lock.map(([n, v]) => row({ title: n, check: st.autoLock === v, onClick: () => { set('autoLock', v); nav.pop(); display(); } })), { header: 'Автоблокировка' }));
      });
    }
    function wallpaper() {
      sub('Обои', (c) => {
        const g = h('div.wp-grid');
        const paint = () => {
          clear(g);
          WALLPAPERS.forEach((w) => g.append(h('button.wp-item.press' + (st.wallpaper === w.id ? '.on' : ''), { type: 'button', onClick: () => { set('wallpaper', w.id); sfx('tick'); paint(); } }, h('div.wp-prev', { 'data-wp': w.id }), h('span', {}, w.name))));
        };
        paint();
        c.append(h('div.pad-x', {}, g));
      });
    }
    function battery() {
      sub('Аккумулятор', (c, pg) => {
        const body = h('div');
        c.append(body);
        let lastKey = '';
        const paint = (force = false) => {
          const b = S.battery;
          const pct = displayBatteryPct(b.level);
          const key = `${pct}|${b.charging}|${b.eternal}|${st.lowPower}|${JSON.stringify(S.usage)}`;
          if (!force && key === lastKey) return;
          lastKey = key;
          const usage = Object.entries(S.usage || {}).filter(([k]) => os.apps[k]).sort((a, b2) => b2[1] - a[1]);
          const tot = usage.reduce((n, [, v]) => n + v, 0) || 1;
          clear(body);
          body.append(
            h('div.bt-hero', {},
              h('div.bt-big', {}, `${pct}`, h('small', {}, '%')),
              h('span', {}, b.eternal ? '⚡ Вечная зарядка активна (Подписка Plus)' : b.charging ? '⚡ Заряжается' : pct <= 20 ? 'Низкий уровень заряда' : 'Питание от аккумулятора'),
            ),
            h('div.bt-bar', {}, h('i', { style: { width: `${pct}%`, background: b.charging ? '#30d158' : pct <= 20 ? '#ff3b30' : st.lowPower ? '#ffd60a' : '#30d158' } })),
            group([
              row({ ic: 'Battery', bg: '#ffd60a', title: 'Режим энергосбережения', right: toggle(st.lowPower, (v) => { set('lowPower', v); paint(true); }) }),
            ], { footer: 'Снижает скорость расхода заряда на 28% (упрощённые визуальные эффекты и фоновая активность).' }),
            group(
              usage.length
                ? usage.map(([k, v]) => h('div.row.usage', {},
                    h('div.app-icon.sm', { style: { background: os.apps[k].bg, width: '29px', height: '29px', color: os.apps[k].fg || '#fff' }, html: icon(os.apps[k].glyph, 17, 2) }),
                    h('div.row-txt', {}, h('div.row-title', {}, os.apps[k].name), h('div.us-bar', {}, h('i', { style: { width: `${(v / tot) * 100}%` } }))),
                    h('div.row-detail', {}, `${Math.round((v / tot) * 100)}%`),
                  ))
                : [row({ title: 'Активность приложений пока не накоплена' })],
              { header: 'Экранное время по приложениям' }
            ),
            group([
              row({
                ic: 'Zap',
                bg: '#30d158',
                title: b.eternal ? 'Вечная зарядка (активна до финала)' : 'Подключить зарядное устройство',
                right: toggle(b.charging, (v) => { os.setCharging(v); paint(true); }),
              }),
            ], { footer: 'При полной разрядке телефона открывается окно подписки с бесплатной активацией вечной зелёной зарядки до конца сюжета.' }),
          );
        };
        paint(true);
        const off = bus.on('battery', () => { if (nav.top === pg) paint(); });
        pg.onDestroy = () => off();
      });
    }
    function passcode() {
      sub('Код-пароль', (c) => {
        const body = h('div');
        const paint = () => {
          clear(body);
          body.append(
            group([
              row({
                title: st.passcodeOn ? 'Выключить код-пароль' : 'Включить код-пароль',
                onClick: async () => {
                  const ok = st.passcodeOn ? await os.askPasscode({ title: 'Введите код-пароль' }) : true;
                  if (ok) { set('passcodeOn', !st.passcodeOn); paint(); }
                },
              }),
              row({
                title: 'Сменить код-пароль', chevron: true,
                onClick: async () => {
                  if (st.passcodeOn && !(await os.askPasscode({ title: 'Введите текущий код' }))) return;
                  const v = await promptDialog({ title: 'Новый код-пароль', message: 'Введите 4 цифры', placeholder: '0000', type: 'tel', host: root });
                  if (v && /^\d{4}$/.test(v)) { set('passcode', v); os.toast('Код-пароль изменён', 'Check'); } else if (v) os.toast('Нужно ровно 4 цифры', 'TriangleAlert');
                },
              }),
            ]),
            group([row({ title: 'Показывать демо-подсказку', right: toggle(st.showHint, (v) => set('showHint', v)) })], { footer: 'Подсказка с кодом на экране ввода нужна только в демо-версии.' }));
        };
        paint(); c.append(body);
      });
    }
    function about() { general(); }
    function general() {
      sub('Основные', (c) => {
        c.append(group([
          row({ title: 'Имя', detail: OWNER.deviceName }),
          row({ title: 'Версия ПО', detail: 'Разблокирован OS 1.0' }),
          row({ title: 'Модель', detail: 'Симулятор iPhone' }),
          row({ title: 'Номер телефона', detail: OWNER.phone }),
          row({ title: 'Ёмкость аккумулятора', detail: '100%' }),
          row({ title: 'Первый запуск', detail: fmtFull(S.startedAt) }),
        ], { header: 'Об этом устройстве' }),
          group([row({ title: 'Сбросить телефон…', danger: true, onClick: async () => { if (await confirmDialog({ title: 'Сбросить телефон?', message: 'Все данные и прогресс будут стёрты, ОС перезапустится.', okLabel: 'Сбросить', danger: true, host: root })) resetAll(); } })]));
      });
    }

    // ───────── Режим разработчика
    function dev() {
      sub('Разработчик', (c) => {
        const body = h('div');
        c.append(body);
        const paint = () => {
          clear(body);
          const flags = Object.entries(S.flags);
          const traces = S.traces.slice(-80).reverse();
          body.append(
            group([
              row({ title: 'Скорость расхода батареи', right: segmented(['1×', '3×', '8×', '20×'], [1, 3, 8, 20].indexOf(st.speed) < 0 ? 0 : [1, 3, 8, 20].indexOf(st.speed), (i) => { st.speed = [1, 3, 8, 20][i]; commit(); }) }),
              row({ title: 'Тест: заряд 20% (алерт)', chevron: true, onClick: () => { S.battery.eternal = false; S.battery.charging = false; S.battery.level = 20; S.battery.warned20 = false; commit(); os.toast('Заряд: 20%', 'Battery'); } }),
              row({ title: 'Тест: заряд 2% (проверка плавности)', chevron: true, onClick: () => { S.battery.eternal = false; S.battery.charging = false; S.battery.level = 2; commit(); os.toast('Заряд: 2%', 'BatteryLow'); } }),
              row({ title: 'Тест: разрядить в 0% (окно подписки)', chevron: true, onClick: () => { S.battery.eternal = false; S.battery.charging = false; S.battery.level = 0.05; commit(); } }),
              row({ title: 'Тест: уведомление', chevron: true, onClick: () => os.notify({ app: 'messages', title: 'Тест', body: 'Проверка уведомлений ОС.', intent: { chat: 'anna' } }) }),
              row({ title: 'Сдвиг времени телефона', detail: `${(S.clockOffset / 36e5).toFixed(0)} ч`, right: h('div.mini-steps', {}, h('button.press', { type: 'button', onClick: () => { S.clockOffset -= 36e5; commit(); paint(); } }, '−1ч'), h('button.press', { type: 'button', onClick: () => { S.clockOffset += 36e5; commit(); paint(); } }, '+1ч')) }),
            ], { header: 'Инструменты' }),
            group([
              row({ title: 'Сбросить сценарий (повторить события)', chevron: true, onClick: () => { S.scenario.fired = {}; S.firstUnlockAt = Date.now(); commit(); os.toast('Сценарий сброшен', 'RotateCcw'); paint(); } }),
              ...SCENARIO.events.map((e) => row({ title: e.id, detail: S.scenario.fired[e.id] ? `✓ ${fmtHM(S.scenario.fired[e.id])}` : '—' })),
            ], { header: 'Сценарий (демо)' }),
            group(flags.length ? flags.map(([k, v]) => row({ title: k, detail: String(v) })) : [row({ title: 'Флагов пока нет' })], { header: `Флаги мира (${flags.length})` }),
            group(traces.length ? traces.map((t) => row({ title: t.type, sub: Object.entries(t).filter(([k]) => !['t', 'type'].includes(k)).map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : v}`).join(' · ') || null, detail: fmtHM(t.t) })) : [row({ title: 'Журнал пуст' })], { header: `Следы игрока (${S.traces.length})` }),
          );
        };
        paint();
      });
    }

    let builtOnce = true;
    return {
      onShow({ intent }) {
        if (!builtOnce) build();
        builtOnce = false;
        if (intent?.page === 'battery') { nav.popToRoot(); battery(); }
      },
    };
  },
};
