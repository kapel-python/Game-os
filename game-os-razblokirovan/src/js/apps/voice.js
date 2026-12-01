import { S, bus, rt, commit, trace } from '../state.js';
import { h, clear, rng, fmtDur, fmtFull } from '../util.js';
import { icon } from '../icons.js';
import { page, Nav, emptyState, confirmDialog } from '../ui/components.js';
import { os } from '../core/os.js';
import { VOICE_VOICES } from '../data/phone.js';

const synth = window.speechSynthesis;
const estDur = (m) => Math.max(4, Math.round((m.text.length / 14) / (VOICE_VOICES[m.voice]?.rate || 1)));

function pickVoice(kind) {
  const vs = (synth?.getVoices?.() || []).filter((v) => /^ru/i.test(v.lang));
  if (!vs.length) return null;
  const re = kind === 'f' ? /milena|katya|alena|irina|anna|female|женск|google/i : /yuri|pavel|male|мужск|maxim|dmitry|google/i;
  return vs.find((v) => re.test(v.name)) || vs[0];
}

export default {
  id: 'voice',
  name: 'Диктофон',
  glyph: 'Mic',
  bg: 'linear-gradient(180deg,#3b3b42,#0c0c0f)',
  fg: '#ff453a',
  drain: 1,

  mount(root) {
    const nav = new Nav(root);
    const list = h('div.vm-list');
    let openId = null, cur = null, liveTimeEl = null;
    const bars = (m) => { const r = rng(m.id.split('').reduce((a, c) => a + c.charCodeAt(0), 0)); return Array.from({ length: 54 }, () => 0.2 + r() * 0.8); };

    const main = page({
      title: 'Диктофон',
      build(c, pg) {
        c.append(list);
        pg.el.append(h('div.rec-dock', {}, h('button.rec-btn.press', { type: 'button', 'aria-label': 'Запись', onClick: () => os.toast('Запись с микрофона появится в следующих версиях', 'Mic') }, h('i'))));
      },
    });
    main.el.classList.add('has-rec');
    nav.push(main);

    function render() {
      clear(list);
      if (!S.voice.length) return list.append(emptyState('Mic', 'Нет записей'));
      const items = [...S.voice].sort((a, b) => b.t - a.t);
      list.append(h('div.grp-body', {}, ...items.map((m) => card(m))));
    }
    function card(m) {
      const open = openId === m.id;
      const isCur = cur && cur.m.id === m.id;
      const el = h('div.vm' + (open ? '.open' : ''), {},
        h('button.vm-head.press', { type: 'button', onClick: () => { openId = open ? null : m.id; trace('openVoice', { id: m.id }); render(); } },
          h('div.vm-t', {}, h('b', {}, m.title), h('span', {}, fmtFull(m.t).replace(' г.,', ' ·'))),
          h('em', {}, fmtDur(estDur(m)))));
      if (open) {
        const b = bars(m);
        const wave = h('div.vm-wave', {}, ...b.map((v) => h('i', { style: { height: `${Math.round(v * 100)}%` } })));
        const prog = h('div.vm-time', {});
        const transcript = h('p.vm-text', {});
        const paint = () => {
          const frac = isCur ? cur.pos / m.text.length : 0;
          [...wave.children].forEach((bar, i) => bar.classList.toggle('on', i / b.length < frac));
          const secs = frac * estDur(m);
          prog.innerHTML = `<span>${fmtDur(secs)}</span><span>−${fmtDur(Math.max(0, estDur(m) - secs))}</span>`;
          if (isCur && liveTimeEl) liveTimeEl.textContent = fmtDur(secs);
          const cut = Math.floor(cur && isCur ? cur.pos : 0);
          transcript.innerHTML = '';
          transcript.append(h('mark', {}, m.text.slice(0, cut)), m.text.slice(cut));
        };
        wave.addEventListener('click', (e) => {
          const r = wave.getBoundingClientRect();
          const f = (e.clientX - r.left) / r.width;
          start(m, Math.floor(f * m.text.length));
        });
        const playBtn = h('button.vm-play.press', {
          type: 'button',
          'aria-label': 'Воспроизвести',
          html: icon(isCur && cur.playing ? 'Pause' : 'Play', 30, 2, 'fill'),
          onClick: () => (isCur && cur.playing ? pause() : isCur && cur.pos > 0 && cur.pos < m.text.length - 1 ? start(m, cur.pos) : start(m, 0)),
        });
        el.append(h('div.vm-body', {}, wave, prog, h('div.vm-ctl', {},
          h('button.press', { type: 'button', html: icon('SkipBack', 24, 2, 'fill'), onClick: () => start(m, Math.max(0, (isCur ? cur.pos : 0) - 60)) }),
          playBtn,
          h('button.press', { type: 'button', html: icon('SkipForward', 24, 2, 'fill'), onClick: () => start(m, Math.min(m.text.length - 1, (isCur ? cur.pos : 0) + 60)) })),
          h('div.vm-tr', {}, h('small', {}, 'Расшифровка'), transcript),
          h('button.vm-del.press', {
            type: 'button',
            onClick: async () => {
              if (await confirmDialog({ title: 'Удалить запись?', message: `«${m.title}» будет удалена.`, okLabel: 'Удалить', danger: true, host: root })) {
                if (isCur) stop();
                S.voice.splice(S.voice.indexOf(m), 1);
                trace('deleteVoice', { id: m.id, title: m.title });
                commit();
                render();
              }
            },
          }, h('span', { html: icon('Trash2', 18, 2) }), ' Удалить')));
        el._paint = paint;
        paint();
      }
      return el;
    }
    const paintOpen = () => {
      const el = list.querySelector('.vm.open');
      el?._paint?.();
      const pb = list.querySelector('.vm-play');
      if (pb) pb.innerHTML = icon(cur?.playing ? 'Pause' : 'Play', 30, 2, 'fill');
    };

    // ───────── Воспроизведение и анимация Dynamic Island при включении/выключении ГС
    function setLive(on, m) {
      if (on) {
        liveTimeEl = h('span.isl-timer', {}, '0:00');
        os.island?.live({
          w: 146,
          onClick: () => {
            if (os.view === 'app' && os.current?.id === 'voice') pause();
            else os.open('voice', { intent: { id: m?.id } });
          },
          node: h('div.isl-live-in', {},
            h('span.isl-mic', { html: icon('Mic', 13, 2.5) }),
            liveTimeEl,
            h('div.isl-wave', {}, h('i'), h('i'), h('i'), h('i')),
          ),
        });
      } else {
        liveTimeEl = null;
        os.island?.live(null);
      }
    }

    function start(m, from = 0) {
      const token = Symbol();
      const vp = VOICE_VOICES[m.voice] || {};
      const totalDur = estDur(m);
      const cps = m.text.length / totalDur;
      cur = { m, pos: from, playing: true, token, start: performance.now(), startChar: from, lastB: performance.now(), bPos: from };

      // Работает даже если в браузере нет установленного русского синтезатора речи (фоллбэк на таймер)
      let spoke = false;
      if (synth) {
        try {
          synth.cancel();
          const u = new SpeechSynthesisUtterance(m.text.slice(from));
          u.lang = 'ru-RU';
          const v = pickVoice(m.voice);
          if (v) u.voice = v;
          u.pitch = vp.pitch || 1;
          u.rate = vp.rate || 1;
          u.volume = Math.min(1, 0.15 + S.settings.volume);
          u.onboundary = (e) => { if (cur?.token !== token) return; cur.bPos = from + e.charIndex; cur.lastB = performance.now(); };
          u.onend = () => { if (cur?.token !== token) return; cur.playing = false; cur.pos = 0; cancelAnimationFrame(cur.raf); finishMedia(); paintOpen(); };
          u.onerror = () => {};
          synth.speak(u);
          spoke = true;
        } catch {}
      }

      const tick = () => {
        if (!cur || cur.token !== token || !cur.playing) return;
        const dt = (performance.now() - cur.lastB) / 1000;
        cur.pos = Math.min(m.text.length, Math.max(cur.pos, cur.bPos + dt * cps * (spoke ? 0.92 : 1)));
        if (liveTimeEl) liveTimeEl.textContent = fmtDur((cur.pos / m.text.length) * totalDur);
        paintOpen();
        if (cur.pos >= m.text.length) {
          cur.playing = false;
          cur.pos = 0;
          synth?.cancel?.();
          finishMedia();
          paintOpen();
          return;
        }
        cur.raf = requestAnimationFrame(tick);
      };
      setLive(true, m);
      tick();
      rt.playing = { title: m.title, paused: false, toggle: () => (cur?.playing ? pause() : start(m, cur?.pos || 0)), stop };
      bus.emit('media');
      trace('playVoice', { id: m.id, title: m.title });
      paintOpen();
    }

    function pause() {
      if (!cur) return;
      synth?.cancel?.();
      cur.playing = false;
      cancelAnimationFrame(cur.raf);
      if (rt.playing) rt.playing.paused = true;
      bus.emit('media');
      setLive(false);
      paintOpen();
    }
    function finishMedia() { rt.playing = null; bus.emit('media'); setLive(false); }
    function stop() {
      synth?.cancel?.();
      if (cur) { cancelAnimationFrame(cur.raf); cur.playing = false; cur.pos = 0; }
      cur = null;
      finishMedia();
    }

    render();
    if (synth) synth.onvoiceschanged = () => {};
    return {
      onShow({ intent }) { if (intent?.id) { openId = intent.id; render(); } },
      onHide() {},
      destroy() { stop(); },
    };
  },
};
