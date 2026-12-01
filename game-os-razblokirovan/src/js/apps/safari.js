import { S, commit, trace, phoneNow, online } from '../state.js';
import { h, clear, uid, SPR, play, dayLabel, fmtHM, esc, finished } from '../util.js';
import { icon } from '../icons.js';
import { openSheet, group, row, emptyState, confirmDialog, segmented } from '../ui/components.js';
import { SITES, FAVORITES, SEARCH_INDEX } from '../data/phone.js';
import { os } from '../core/os.js';
import { sfx } from '../sfx.js';

const cleanHost = (s) => s.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/.*$/, '');
const cleanStoryKey = (s) => s.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/$/, '');
const looksUrl = (s) => /^(https?:\/\/[^\s]+|[a-z0-9а-яё-]+(\.[a-z0-9а-яё-]+)+(\/[^\s]*)?)$/i.test(s.trim());

async function clientSearch(q) {
  const results = [];
  try {
    const wp = await fetch(`https://ru.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(q)}&utf8=1&format=json&srlimit=8&origin=*`, { signal: AbortSignal.timeout(4000) });
    const data = await wp.json();
    for (const it of data?.query?.search || []) {
      results.push({
        title: `${it.title} — Википедия`,
        url: `https://ru.m.wikipedia.org/wiki/${encodeURIComponent(it.title.replace(/ /g, '_'))}`,
        snippet: (it.snippet || '').replace(/<[^>]+>/g, '').replace(/&quot;/g, '"'),
      });
    }
  } catch {}
  return results;
}

function externalUrl(raw) {
  try {
    const url = new URL(raw);
    return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password ? url.href : null;
  } catch { return null; }
}

function externalLink(url, label) {
  return h('a.sf-btn.press', { href: url, target: '_blank', rel: 'noopener noreferrer' }, label);
}

function resolve(input) {
  const q = (input || '').trim();
  if (!q || q === 'start') return 'start';
  if (q.startsWith('search:') || q.startsWith('web:')) return q;
  const sk = cleanStoryKey(q);
  if (Object.hasOwn(SITES, sk)) return sk;
  if (looksUrl(q)) {
    const full = /^https?:\/\//i.test(q) ? q : `https://${q}`;
    return `web:${full}`;
  }
  return `search:${q}`;
}

function titleOf(u) {
  if (!u || u === 'start') return 'Избранное';
  if (u.startsWith('search:')) return `Поиск: ${u.slice(7)}`;
  if (u.startsWith('web:')) return cleanHost(u.slice(4));
  return SITES[u]?.title || u;
}
function hostOf(u) {
  if (!u || u === 'start') return 'Поиск или веб-сайт';
  if (u.startsWith('search:')) return u.slice(7);
  if (u.startsWith('web:')) return cleanHost(u.slice(4));
  return u;
}

export default {
  id: 'safari',
  name: 'Safari',
  glyph: 'Compass',
  bg: 'linear-gradient(180deg,#58b8ff,#0a6cff)',
  drain: 1,
  shortcuts: [{ title: 'Новая вкладка', icon: 'Plus', intent: { newTab: true } }],

  mount(root) {
    root.classList.add('safari');
    const B = S.browser;
    const tabNow = () => B.tabs.find((t) => t.id === B.active) || B.tabs[0];
    const urlNow = () => tabNow().stack[tabNow().idx];

    const content = h('div.sf-scroll');
    const progress = h('i.sf-progress');
    const urlText = h('span.sf-url');
    const urlInput = h('input', {
      type: 'text',
      placeholder: 'Поиск или адрес (напр. ya.ru)',
      autocapitalize: 'off',
      autocorrect: 'off',
      spellcheck: 'false',
      enterkeyhint: 'go',
    });
    const pill = h('div.sf-pill.glass-ui', {},
      h('span.sf-lock', { html: icon('Lock', 13, 2.6) }),
      urlText,
      urlInput,
      h('button.sf-reload', { type: 'button', html: icon('RefreshCw', 16, 2.4), onClick: () => load() }),
    );
    const btn = (ic, label, fn, id) => h('button.sf-tb.press', { type: 'button', 'aria-label': label, 'data-id': id, html: icon(ic, 23, 2), onClick: fn });
    const tabsBtn = h('button.sf-tb.press', { type: 'button', 'aria-label': 'Вкладки', onClick: () => tabSwitcher() });
    const tools = h('div.sf-tools', {},
      btn('ChevronLeft', 'Назад', () => step(-1), 'back'),
      btn('ChevronRight', 'Вперёд', () => step(1), 'fwd'),
      btn('Home', 'Стартовая', () => navigate('start'), 'home'),
      btn('Bookmark', 'Закладки и история', () => library()),
      tabsBtn,
    );
    const bar = h('div.sf-bar', {}, progress, pill, tools);
    root.append(content, bar);

    pill.addEventListener('click', (e) => { if (!e.target.closest('.sf-reload')) edit(); });
    function edit() {
      pill.classList.add('editing');
      const u = urlNow();
      urlInput.value = u === 'start' ? '' : u.startsWith('search:') ? u.slice(7) : u.startsWith('web:') ? u.slice(4) : u;
      urlInput.focus();
      urlInput.select();
    }
    urlInput.addEventListener('blur', () => setTimeout(() => pill.classList.remove('editing'), 100));
    urlInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { navigate(urlInput.value); urlInput.blur(); }
      else if (e.key === 'Escape') urlInput.blur();
    });

    function navigate(input) {
      const t = tabNow();
      const u = resolve(input);
      if (u === 'weather.example') {
        os.open('weather');
        return;
      }
      t.stack = t.stack.slice(0, t.idx + 1);
      t.stack.push(u);
      t.idx = t.stack.length - 1;
      if (u.startsWith('search:')) {
        const q = u.slice(7);
        B.searches.unshift({ q, t: phoneNow() });
        B.searches = B.searches.slice(0, 20);
        trace('search', { q, where: 'safari' });
      } else if (u.startsWith('web:')) {
        const raw = u.slice(4);
        B.history.unshift({ url: u, title: cleanHost(raw), t: phoneNow() });
        trace('visit', { url: raw });
      } else if (SITES[u] && u !== 'start') {
        B.history.unshift({ url: u, title: SITES[u].title, t: phoneNow() });
        trace('visit', { url: u });
      }
      commit();
      load();
    }

    function step(d) {
      const t = tabNow();
      const n = t.idx + d;
      if (n < 0 || n >= t.stack.length) return;
      t.idx = n;
      commit();
      load();
    }

    let progTimer;
    function startProgress() {
      clearTimeout(progTimer);
      progress.style.transition = 'none';
      progress.style.width = '0%';
      progress.style.opacity = '1';
      void progress.offsetWidth;
      progress.style.transition = 'width 1.2s cubic-bezier(.15,.8,.2,1)';
      progress.style.width = '84%';
      progTimer = setTimeout(finishProgress, 4500);
    }
    function finishProgress() {
      clearTimeout(progTimer);
      progress.style.transition = 'width .22s ease-out';
      progress.style.width = '100%';
      setTimeout(() => (progress.style.opacity = '0'), 200);
    }

    function syncChrome() {
      const u = urlNow();
      urlText.textContent = hostOf(u);
      pill.classList.toggle('start', u === 'start');
      tabsBtn.innerHTML = `<span class="tabs-ic">${B.tabs.length}</span>`;
      const t = tabNow();
      tools.querySelector('[data-id=back]').classList.toggle('dis', t.idx <= 0);
      tools.querySelector('[data-id=fwd]').classList.toggle('dis', t.idx >= t.stack.length - 1);
    }

    let loadId = 0;
    async function load() {
      const id = ++loadId;
      syncChrome();
      startProgress();
      try { await render(urlNow()); }
      finally {
        if (id === loadId) {
          finishProgress();
          content.scrollTop = 0;
        }
      }
    }

    async function render(u) {
      clear(content);
      const wrap = h('div.sf-page');
      content.append(wrap);
      wrap.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180 });

      if (u === 'start') {
        const quickSearch = h('form.sf-start-search', {
          onSubmit: (e) => {
            e.preventDefault();
            const v = quickInput.value.trim();
            if (v) navigate(v);
          },
        });
        const quickInput = h('input', { type: 'search', placeholder: 'Найти в Яндексе / Сети или ввести сайт…' });
        quickSearch.append(h('span.sf-ya-badge', {}, 'Я'), quickInput, h('button.press', { type: 'submit', html: icon('ArrowRight', 18, 2.4) }));

        wrap.append(
          h('div.sf-hero-box', {},
            h('div.sf-hero-title', {}, 'Браузер Safari'),
            quickSearch,
          ),
          h('h2.sf-h', {}, 'Избранное'),
          h('div.sf-favs', {}, FAVORITES.map((f) =>
            h('button.sf-fav.press', { type: 'button', onClick: () => navigate(f.url) },
              h('i', { style: { background: f.color } }, f.glyph),
              h('span', {}, f.title),
            )
          )),
          B.searches.length ? h('h2.sf-h.sm', {}, 'Недавние запросы') : null,
          B.searches.length ? group(B.searches.slice(0, 4).map((s) => row({ ic: 'Search', bg: '#8e8e93', title: s.q, onClick: () => navigate(`search:${s.q}`) }))) : null,
        );
        return;
      }

      if (!online() && !SITES[u]) {
        wrap.append(
          emptyState('WifiOff', 'Нет подключения к интернету', 'Проверьте Wi-Fi, сотовую связь или выключите авиарежим.'),
          h('button.sf-btn.press', { type: 'button', onClick: () => load() }, 'Повторить'),
        );
        return;
      }

      if (u.startsWith('web:')) {
        const url = externalUrl(u.slice(4));
        wrap.append(emptyState('Globe', url ? cleanHost(url) : 'Некорректный адрес',
          url ? 'Внешние сайты открываются в отдельной вкладке. Игровой телефон останется открыт.' : 'Введите адрес HTTP или HTTPS.'));
        if (url) wrap.append(externalLink(url, 'Открыть сайт ↗'));
        return;
      }

      if (u.startsWith('search:')) {
        const q = u.slice(7);
        const words = q.toLowerCase().split(/\s+/).filter((w) => w.length > 1);
        const localMatches = SEARCH_INDEX
          .map((r) => ({ r, s: words.reduce((n, w) => n + (r.kw.some((k) => k.includes(w) || w.includes(k)) ? 2 : 0) + (r.title.toLowerCase().includes(w) ? 1 : 0), 0) }))
          .filter((x) => x.s > 0)
          .sort((a, b) => b.s - a.s);

        const openYaBtn = externalLink(`https://ya.ru/search/?text=${encodeURIComponent(q)}`, 'Открыть поиск в Яндексе ↗');

        const liveBox = h('div.sf-live-results', {}, h('div.sf-loading', {}, 'Поиск в интернете…'));
        wrap.append(
          h('div.sr-q', { html: icon('Search', 16, 2.4) + `<span>Результаты по запросу «${esc(q)}»</span>` }),
          openYaBtn,
        );

        localMatches.forEach(({ r }) => {
          wrap.append(h('button.sr-item.press', { type: 'button', onClick: () => navigate(r.url) },
            h('small', {}, `📌 Локальная сеть · ${r.url}`),
            h('b', {}, r.title),
            h('p', {}, r.snippet),
          ));
        });

        wrap.append(liveBox);

        try {
          const results = await clientSearch(q);
          clear(liveBox);
          if (results.length) {
            results.forEach((r) => {
              liveBox.append(h('button.sr-item.press', { type: 'button', onClick: () => navigate(r.url) },
                h('small', {}, cleanHost(r.url)),
                h('b', {}, r.title),
                r.snippet ? h('p', {}, r.snippet) : null,
              ));
            });
          } else if (!localMatches.length) {
            liveBox.append(emptyState('Globe', 'Ничего не найдено', 'Нажмите кнопку выше, чтобы открыть запрос напрямую в Яндексе.'));
          }
        } catch {
          clear(liveBox);
          if (!localMatches.length) liveBox.append(emptyState('Globe', 'Не удалось загрузить выдачу'));
        }
        return;
      }

      const site = SITES[u];
      if (!site) {
        wrap.append(emptyState('TriangleAlert', 'Не удаётся открыть страницу', `Сервер «${u}» не найден.`));
        return;
      }
      const art = h('article.site', { html: site.html });
      art.querySelectorAll('[data-go]').forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); navigate(a.dataset.go); }));
      wrap.append(art);
    }

    // ───────── Вкладки
    function tabSwitcher() {
      sfx('tick');
      const ov = h('div.sf-tabs');
      const grid = h('div.sf-tgrid');
      const paint = () => {
        clear(grid);
        B.tabs.forEach((t) => {
          const u = t.stack[t.idx];
          const card = h('div.sf-tcard' + (t.id === B.active ? '.on' : ''), {},
            h('div.sf-tcard-hd', {}, h('b', {}, titleOf(u, t)), h('button', { type: 'button', html: icon('X', 15, 2.6), onClick: (e) => { e.stopPropagation(); closeTab(t.id); } })),
            h('div.sf-tcard-pv', {}, u === 'start' ? h('div.pv-start', { html: icon('Compass', 40, 1.6) }) : h('div.pv-site', {}, h('b', {}, titleOf(u, t)), h('small', {}, hostOf(u)), h('i'), h('i'), h('i.s'))));
          card.addEventListener('click', () => { B.active = t.id; commit(); close(); load(); });
          grid.append(card);
        });
      };
      const close = () => { const a = ov.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, fill: 'forwards' }); finished(a).then(() => ov.remove()); };
      const closeTab = (id) => {
        trace('closeTab', { url: B.tabs.find((x) => x.id === id)?.stack.at(-1) });
        B.tabs = B.tabs.filter((x) => x.id !== id);
        if (!B.tabs.length) B.tabs.push({ id: uid(), stack: ['start'], idx: 0 });
        if (!B.tabs.some((x) => x.id === B.active)) B.active = B.tabs.at(-1).id;
        commit(); paint(); load();
      };
      ov.append(
        h('div.sf-tabs-top', {},
          h('button.sf-tt.press', { type: 'button', html: icon('Plus', 22, 2.4), onClick: () => { newTab(); close(); } }),
          h('b', {}, `${B.tabs.length} ${B.tabs.length === 1 ? 'вкладка' : 'вкладки'}`),
          h('button.sf-tt.press', { type: 'button', onClick: close }, 'Готово'),
        ),
        grid,
      );
      paint();
      root.append(ov);
      play(ov, { opacity: 0, transform: 'scale(1.04)' }, { opacity: 1, transform: 'scale(1)' }, SPR.smooth, { opacity: '', transform: '' });
    }
    function newTab() {
      const t = { id: uid(), stack: ['start'], idx: 0 };
      B.tabs.push(t); B.active = t.id; commit(); load();
    }

    // ───────── История и закладки
    function library() {
      openSheet({
        title: 'Библиотека', full: true, host: root,
        build(body, ctl) {
          let i = 0;
          const box = h('div');
          const seg = segmented(['История', 'Закладки'], 0, (k) => { i = k; paint(); });
          body.append(h('div.pad-x', {}, seg), box);
          const paint = () => {
            clear(box);
            if (i === 0) {
              if (!B.history.length) return box.append(emptyState('Clock', 'История пуста'));
              const list = [...B.history].sort((a, b) => b.t - a.t);
              const days = {};
              list.forEach((e) => (days[dayLabel(e.t)] = days[dayLabel(e.t)] || []).push(e));
              Object.entries(days).forEach(([d, es]) => box.append(group(es.map((e) => row({
                ic: 'Globe', bg: '#0a84ff', title: e.title, sub: hostOf(e.url), detail: fmtHM(e.t),
                onClick: () => { ctl.close(); navigate(e.url); },
              })), { header: d })));
              box.append(h('button.sf-clear.press', {
                type: 'button',
                onClick: async () => {
                  if (await confirmDialog({ title: 'Очистить историю?', message: 'Все посещённые сайты и поиски будут удалены.', okLabel: 'Очистить', danger: true, host: root })) {
                    trace('clearHistory', { n: B.history.length });
                    B.history = []; B.searches = [];
                    commit(); paint(); render(urlNow());
                  }
                },
              }, 'Очистить историю'));
            } else {
              const cur = urlNow();
              const canBookmark = cur && cur !== 'start' && !cur.startsWith('search:') && !B.bookmarks.includes(cur);
              if (canBookmark) {
                box.append(group([row({
                  ic: 'Plus', bg: '#30d158', title: 'Добавить текущую страницу в закладки', sub: hostOf(cur),
                  onClick: () => { B.bookmarks.unshift(cur); commit(); paint(); os.toast('Добавлено в закладки', 'Bookmark'); },
                })]));
              }
              box.append(B.bookmarks.length
                ? group(B.bookmarks.map((u) => row({
                    ic: 'Bookmark', bg: '#ff9f0a', title: SITES[u]?.title || hostOf(u), sub: hostOf(u),
                    onClick: () => { ctl.close(); navigate(u); },
                  })))
                : emptyState('Bookmark', 'Нет закладок'));
            }
          };
          paint();
        },
      });
    }

    load();
    return {
      onShow({ intent }) {
        if (intent?.newTab) newTab();
        if (intent?.q) navigate(`search:${intent.q}`);
        if (intent?.url) navigate(intent.url);
      },
    };
  },
};
