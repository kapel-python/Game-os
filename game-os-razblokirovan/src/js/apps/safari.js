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

let backendAvailable = null;
async function checkBackend() {
  if (backendAvailable !== null) return backendAvailable;
  try {
    const r = await fetch('/api/search?q=', { method: 'GET' });
    const ct = r.headers.get('content-type') || '';
    backendAvailable = r.ok && ct.includes('application/json');
  } catch {
    backendAvailable = false;
  }
  return backendAvailable;
}

async function clientSearch(q) {
  const results = [];
  try {
    const wp = await fetch(`https://ru.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(q)}&utf8=1&format=json&srlimit=8&origin=*`);
    const data = await wp.json();
    for (const it of data?.query?.search || []) {
      results.push({
        title: `${it.title} — Википедия`,
        url: `https://ru.m.wikipedia.org/wiki/${encodeURIComponent(it.title.replace(/ /g, '_'))}`,
        snippet: (it.snippet || '').replace(/<[^>]+>/g, '').replace(/&quot;/g, '"'),
      });
    }
  } catch {}
  try {
    const ddg = await fetch(`https://api.duckduckgo.com/?q=${encodeURIComponent(q)}&format=json&no_html=1`);
    const d = await ddg.json();
    if (d?.AbstractURL && d?.AbstractText) {
      results.unshift({ title: d.Heading || q, url: d.AbstractURL, snippet: d.AbstractText });
    }
    for (const t of (d?.RelatedTopics || []).slice(0, 4)) {
      if (t?.FirstURL && t?.Text) results.push({ title: t.Text.slice(0, 72), url: t.FirstURL, snippet: t.Text });
    }
  } catch {}
  return results;
}

function navInterceptorScript(finalUrl) {
  return `<script>
(function(){
  var FINAL = ${JSON.stringify(finalUrl).replace(/</g, '\\u003c')};
  function abs(h){ try { return new URL(h, FINAL).toString(); } catch(e){ return null; } }
  window.addEventListener('load', function(){
    try { window.parent.postMessage({ type: 'safari-meta', url: FINAL, title: document.title || FINAL }, '*'); } catch(e){}
  });
  document.addEventListener('click', function(e){
    var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (!a) return;
    var href = a.getAttribute('href') || '';
    if (!href || href.startsWith('#') || href.startsWith('javascript:')) return;
    var full = abs(href);
    if (!full || !/^https?:/i.test(full)) return;
    e.preventDefault();
    e.stopPropagation();
    window.parent.postMessage({ type: 'safari-open-web', url: full }, '*');
  }, true);
  document.addEventListener('submit', function(e){
    var f = e.target;
    if (!f || f.tagName !== 'FORM') return;
    e.preventDefault();
    var q = f.querySelector('input[name="text"],input[name="q"],input[type="search"],input[type="text"]');
    if (q && q.value.trim()) {
      window.parent.postMessage({ type: 'safari-search', q: q.value.trim() }, '*');
    }
  }, true);
})();
<\/script>`;
}

function mdToHtml(md, baseUrl) {
  const lines = (md || '').split('\n');
  let title = '';
  const bodyLines = [];
  for (const l of lines) {
    if (l.startsWith('Title:')) { title = l.slice(6).trim(); continue; }
    if (l.startsWith('URL Source:') || l.startsWith('Markdown Content:') || l.startsWith('Published Time:')) continue;
    bodyLines.push(l);
  }
  const safe = bodyLines.join('\n')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/!\[([^\]]*)\]\((https?:\/\/[^)\s]+)\)/g, '<img src="$2" alt="$1" style="max-width:100%;border-radius:12px;margin:8px 0">')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2">$1</a>')
    .replace(/^###\s+(.+)$/gm, '<h3>$1</h3>')
    .replace(/^##\s+(.+)$/gm, '<h2>$1</h2>')
    .replace(/^#\s+(.+)$/gm, '<h1>$1</h1>')
    .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
    .replace(/\n{2,}/g, '</p><p>');
  return { title, html: `<p>${safe}</p>` };
}

async function buildClientSrcdoc(targetUrl) {
  let u;
  try { u = new URL(targetUrl); } catch { u = new URL('https://ya.ru'); }
  const host = u.hostname.replace(/^www\./, '');

  // 1) Яндекс — интерактивная мобильная главная и живой поиск внутри телефона
  if (host === 'ya.ru' || host.endsWith('.yandex.ru') || host === 'yandex.ru') {
    const q = u.searchParams.get('text') || '';
    const items = q ? await clientSearch(q) : [];
    const resultsHtml = q
      ? (items.length
          ? items.map((r) => `<a href="${esc(r.url)}" class="res"><small>${esc(cleanHost(r.url))}</small><b>${esc(r.title)}</b><p>${esc(r.snippet || '')}</p></a>`).join('')
          : `<p style="color:#777;padding:20px 0">По запросу «${esc(q)}» ничего не найдено.</p>`)
      : `<div class="quick">
          <a href="https://ru.m.wikipedia.org/wiki/Заглавная_страница">🌐 Википедия</a>
          <a href="https://habr.com/ru/articles/">💻 Хабр</a>
          <a href="https://ru.m.wikipedia.org/wiki/Москва">📍 Москва</a>
          <a href="https://ru.m.wikipedia.org/wiki/Искусственный_интеллект">✨ ИИ</a>
        </div>`;
    return `<!doctype html><html lang="ru"><head><meta charset="utf-8"><title>${q ? esc(q) + ' — Яндекс: нашлось' : 'Яндекс'}</title>
    <style>
      body{margin:0;font-family:-apple-system,BlinkMacSystemFont,sans-serif;background:#fff;color:#111;padding:20px 16px 40px}
      .logo{font-size:32px;font-weight:800;letter-spacing:-.03em;margin:14px 0 16px;text-align:${q ? 'left' : 'center'}}
      .logo span{color:#fc3f1d}
      form{display:flex;border:2px solid #fc3f1d;border-radius:16px;overflow:hidden;height:44px;margin-bottom:18px}
      input{flex:1;border:0;padding:0 14px;font-size:16px;outline:none;min-width:0}
      button{background:#fc3f1d;color:#fff;border:0;padding:0 18px;font-weight:700;font-size:15px;cursor:pointer}
      .quick{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:18px}
      .quick a{display:block;padding:14px;border-radius:14px;background:#f4f4f6;color:#111;text-decoration:none;font-weight:600;font-size:14px}
      .res{display:block;padding:12px 0;border-bottom:1px solid #eee;text-decoration:none;color:inherit}
      .res small{color:#2e7d32;font-size:12px;display:block}
      .res b{color:#1a0dab;font-size:16.5px;display:block;margin:2px 0}
      .res p{color:#444;font-size:13.5px;margin:3px 0 0;line-height:1.35}
    </style>${navInterceptorScript(targetUrl)}</head><body>
      <div class="logo"><span>Я</span>ндекс</div>
      <form><input name="text" value="${esc(q)}" placeholder="Найдётся всё"><button type="submit">Найти</button></form>
      ${resultsHtml}
    </body></html>`;
  }

  // 2) Wikipedia (RU/EN и др.) — оригинальный мобильный HTML через официальный CORS REST API
  const wikiMatch = /^([a-z-]+)\.(?:m\.)?wikipedia\.org$/i.exec(host);
  if (wikiMatch) {
    const lang = wikiMatch[1];
    let slug = decodeURIComponent(u.pathname.replace(/^\/wiki\//, '') || 'Заглавная_страница');
    if (!slug || slug === '/') slug = lang === 'ru' ? 'Заглавная_страница' : 'Main_Page';
    try {
      const wr = await fetch(`https://${lang}.wikipedia.org/api/rest_v1/page/html/${encodeURIComponent(slug)}`);
      if (wr.ok) {
        let html = await wr.text();
        const styleFix = `<base href="https://${lang}.wikipedia.org/wiki/"><style>html,body{max-width:100vw!important;overflow-x:hidden!important;font-family:-apple-system,sans-serif!important;padding:10px 14px!important;box-sizing:border-box!important}img{max-width:100%!important;height:auto!important}table{max-width:100%!important;display:block;overflow-x:auto}</style>${navInterceptorScript(`https://${lang}.m.wikipedia.org/wiki/${encodeURIComponent(slug)}`)}`;
        html = html.replace(/<base[^>]*>/gi, '');
        html = /<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, (m) => m + styleFix) : styleFix + html;
        return html;
      }
    } catch {}
  }

  // 3) Любой внешний сайт (Хабр, СМИ, блоги и т.д.) через CORS-ридер Jina Reader
  try {
    const jr = await fetch(`https://r.jina.ai/${targetUrl}`, { headers: { Accept: 'text/plain' } });
    if (jr.ok) {
      const txt = await jr.text();
      const parsed = mdToHtml(txt, targetUrl);
      return `<!doctype html><html lang="ru"><head><meta charset="utf-8"><title>${esc(parsed.title || host)}</title>
      <style>
        body{margin:0;padding:16px 16px 42px;font-family:-apple-system,BlinkMacSystemFont,sans-serif;line-height:1.5;color:#1c1c1e;background:#fff;word-break:break-word}
        h1{font-size:22px;line-height:1.25;margin:6px 0 12px} h2{font-size:18px;margin:18px 0 8px} h3{font-size:16px;margin:14px 0 6px}
        p{font-size:15.5px;margin:8px 0} a{color:#0a84ff;text-decoration:none}
        .domain{font-size:12px;color:#8e8e93;text-transform:uppercase;letter-spacing:.04em;font-weight:600}
      </style>${navInterceptorScript(targetUrl)}</head><body>
        <div class="domain">${esc(host)}</div>
        ${parsed.title ? `<h1>${esc(parsed.title)}</h1>` : ''}
        ${parsed.html}
      </body></html>`;
    }
  } catch {}

  return `<!doctype html><html lang="ru"><head><meta charset="utf-8"><title>${esc(host)}</title></head>
  <body style="font-family:-apple-system,sans-serif;padding:36px 20px;text-align:center;color:#555">
    <h3 style="color:#111">${esc(host)}</h3>
    <p style="font-size:14px">Сайт ограничил встраивание внутри мини-браузера.</p>
    <p><a href="${esc(targetUrl)}" target="_blank" rel="noopener" style="color:#0a84ff;font-weight:600">Открыть в новой вкладке ↗</a></p>
  </body></html>`;
}

function resolve(input) {
  const q = (input || '').trim();
  if (!q || q === 'start') return 'start';
  if (q.startsWith('search:') || q.startsWith('web:')) return q;
  const sk = cleanStoryKey(q);
  if (SITES[sk]) return sk;
  if (looksUrl(q)) {
    const full = /^https?:\/\//i.test(q) ? q : `https://${q}`;
    return `web:${full}`;
  }
  return `search:${q}`;
}

function titleOf(u, tab) {
  if (!u || u === 'start') return 'Избранное';
  if (u.startsWith('search:')) return `Поиск: ${u.slice(7)}`;
  if (u.startsWith('web:')) return tab?.webTitle || cleanHost(u.slice(4));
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
    const webWrap = h('div.sf-web-wrap', { style: { display: 'none' } });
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
      h('button.sf-reload', { type: 'button', html: icon('RefreshCw', 16, 2.4), onClick: () => load(true) }),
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
    root.append(content, webWrap, bar);

    // Слушаем переходы внутри реального веб-браузера (iframe proxy)
    const onMsg = (e) => {
      const d = e.data;
      if (e.source !== webWrap.querySelector('iframe')?.contentWindow || !d || typeof d !== 'object') return;
      if (d.url && (typeof d.url !== 'string' || !/^https?:\/\//i.test(d.url))) return;
      const t = tabNow();
      if (d.type === 'safari-navigate' && d.url) {
        const nextU = `web:${d.url}`;
        if (urlNow() !== nextU) {
          t.stack = t.stack.slice(0, t.idx + 1);
          t.stack.push(nextU);
          t.idx = t.stack.length - 1;
          B.history.unshift({ url: nextU, title: cleanHost(d.url), t: phoneNow() });
          trace('visit', { url: d.url });
          commit();
          syncChrome();
          startProgress();
        }
      } else if (d.type === 'safari-meta' && d.url) {
        t.webTitle = d.title || cleanHost(d.url);
        const hItem = B.history[0];
        if (hItem && hItem.url === `web:${d.url}` && d.title) hItem.title = d.title;
        finishProgress();
        syncChrome();
      } else if (d.type === 'safari-open-web' && d.url) {
        navigate(d.url);
      } else if (d.type === 'safari-search' && d.q) {
        navigate(`https://ya.ru/search/?text=${encodeURIComponent(d.q)}`);
      }
    };
    window.addEventListener('message', onMsg);

    urlText.addEventListener('click', () => edit());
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

    let loadVersion = 0;
    async function load(reload = false) {
      const u = urlNow();
      syncChrome();

      const request = ++loadVersion;
      if (u.startsWith('web:') && online()) {
        content.style.display = 'none';
        webWrap.style.display = 'flex';
        clear(webWrap);
        startProgress();
        const targetUrl = u.slice(4);
        const frame = h('iframe.sf-iframe', {
          title: 'Веб-страница', src: targetUrl, referrerpolicy: 'no-referrer',
          sandbox: 'allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox',
        });
        frame.addEventListener('load', finishProgress);
        const reader = h('button.sf-web-action', { type: 'button', onClick: async () => {
          reader.disabled = true;
          reader.textContent = 'Загрузка…';
          const doc = await buildClientSrcdoc(targetUrl);
          if (request !== loadVersion) return;
          frame.removeAttribute('src');
          frame.srcdoc = doc;
          reader.textContent = 'Режим чтения';
        } }, 'Режим чтения');
        const external = h('a.sf-web-action', { href: targetUrl, target: '_blank', rel: 'noopener noreferrer' }, 'Открыть отдельно ↗');
        const notice = h('div.sf-web-notice', {}, h('span', {}, 'Некоторые сайты запрещают встраивание. Режим чтения может отправить адрес стороннему сервису.'), reader, external);
        webWrap.append(frame, notice);
        return;
      }

      // Обычные / внутренние страницы и живой поиск
      webWrap.style.display = 'none';
      clear(webWrap);
      content.style.display = '';
      startProgress();
      await render(u);
      finishProgress();
      content.scrollTop = 0;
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

      if (!online()) {
        wrap.append(
          emptyState('WifiOff', 'Нет подключения к интернету', 'Проверьте Wi-Fi, сотовую связь или выключите авиарежим.'),
          h('button.sf-btn.press', { type: 'button', onClick: () => load(true) }, 'Повторить'),
        );
        return;
      }

      if (u.startsWith('search:')) {
        const q = u.slice(7);
        const words = q.toLowerCase().split(/\s+/).filter((w) => w.length > 1);
        const localMatches = SEARCH_INDEX
          .map((r) => ({ r, s: words.reduce((n, w) => n + (r.kw.some((k) => k.includes(w) || w.includes(k)) ? 2 : 0) + (r.title.toLowerCase().includes(w) ? 1 : 0), 0) }))
          .filter((x) => x.s > 0)
          .sort((a, b) => b.s - a.s);

        const openYaBtn = h('button.sf-open-engine.press', {
          type: 'button',
          onClick: () => navigate(`https://ya.ru/search/?text=${encodeURIComponent(q)}`),
        }, h('span.sf-ya-badge.sm', {}, 'Я'), `Открыть «${q}» в Яндекс.Поиске`, h('span', { html: icon('ExternalLink', 15, 2.2) }));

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
          let results = [];
          if (await checkBackend()) {
            const resp = await fetch(`/api/search?q=${encodeURIComponent(q)}`);
            const data = await resp.json();
            results = data.results || [];
          } else {
            results = await clientSearch(q);
          }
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
      destroy() {
        window.removeEventListener('message', onMsg);
      },
    };
  },
};
