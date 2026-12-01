import { h } from '../util.js';
import { icon } from '../icons.js';
import { sfx, haptic } from '../sfx.js';
import { os } from '../core/os.js';

export default {
  id: 'calculator',
  name: 'Калькулятор',
  glyph: 'Calculator',
  bg: 'linear-gradient(180deg,#ffb340,#ff8a00)',
  statusBar: 'light',
  drain: 0.8,

  mount(root) {
    root.classList.add('calc');
    let cur = '0', acc = null, op = null, fresh = true, hot = null;
    const disp = h('div.calc-disp');
    const fmt = (s) => {
      if (s === 'Ошибка') return s;
      const [i, f] = s.replace('-', '').split('.');
      const body = i.replace(/\B(?=(\d{3})+(?!\d))/g, '\u202f') + (f !== undefined ? ',' + f : '');
      return (s.startsWith('-') ? '−' : '') + body;
    };
    const num = (s) => parseFloat(s);
    const norm = (n) => {
      if (!isFinite(n)) return 'Ошибка';
      let s = String(+n.toPrecision(10));
      if (s.includes('e')) s = n.toExponential(4);
      return s;
    };
    function paint() {
      const t = fmt(cur);
      disp.textContent = t;
      disp.style.fontSize = `${Math.max(40, Math.min(88, 600 / Math.max(5, t.length)))}px`;
      ac.textContent = cur !== '0' || (acc !== null && !fresh) ? 'C' : 'AC';
      opBtns.forEach((b) => b.classList.toggle('active', b.dataset.op === hot));
    }
    function compute() {
      if (acc === null || !op) return;
      const a = acc, b = num(cur);
      const r = op === '+' ? a + b : op === '−' ? a - b : op === '×' ? a * b : b === 0 ? NaN : a / b;
      cur = norm(r);
    }
    function press(k) {
      sfx('tick'); haptic(5);
      if (cur === 'Ошибка' && k !== 'AC') { if (!/\d/.test(k)) return; cur = '0'; }
      if (/^\d$/.test(k)) {
        if (fresh) { cur = k; fresh = false; } else if (cur.replace(/[-.]/g, '').length < 9) cur = cur === '0' ? k : cur + k;
        hot = null;
      } else if (k === ',') {
        if (fresh) { cur = '0.'; fresh = false; } else if (!cur.includes('.')) cur += '.';
      } else if (k === 'AC' || k === 'C') {
        if (cur !== '0' && !fresh) { cur = '0'; fresh = true; } else { cur = '0'; acc = null; op = null; fresh = true; hot = null; }
      } else if (k === '±') {
        if (cur !== '0') cur = cur.startsWith('-') ? cur.slice(1) : '-' + cur;
      } else if (k === '%') {
        cur = norm(num(cur) / 100);
      } else if (k === '=') {
        if (op && acc !== null) { compute(); acc = null; op = null; fresh = true; hot = null; }
      } else {
        // оператор
        if (op && acc !== null && !fresh) compute();
        acc = num(cur);
        op = k; hot = k; fresh = true;
      }
      paint();
    }
    const mk = (k, cls = '') => h('button.calc-key.press', { class: cls, 'data-op': ['÷', '×', '−', '+'].includes(k) ? k : null, onClick: () => press(k) }, k === '0' ? h('span', {}, '0') : k);
    const ac = mk('AC', 'fn');
    const opBtns = [];
    const rows = [
      [ac, mk('±', 'fn'), mk('%', 'fn'), (opBtns[0] = mk('÷', 'op'))],
      [mk('7'), mk('8'), mk('9'), (opBtns[1] = mk('×', 'op'))],
      [mk('4'), mk('5'), mk('6'), (opBtns[2] = mk('−', 'op'))],
      [mk('1'), mk('2'), mk('3'), (opBtns[3] = mk('+', 'op'))],
      [mk('0', 'zero'), mk(','), mk('=', 'op')],
    ];
    root.append(h('div.calc-wrap', {}, h('div.calc-out', {}, disp), h('div.calc-pad', {}, rows)));
    paint();
    const onKey = (e) => {
      if (os.current?.id !== 'calculator' || os.view !== 'app') return;
      const m = { '*': '×', '/': '÷', '-': '−', '+': '+', Enter: '=', '=': '=', Escape: 'AC', ',': ',', '.': ',', '%': '%' };
      if (/^\d$/.test(e.key)) press(e.key);
      else if (m[e.key]) press(m[e.key]);
      else if (e.key === 'Backspace') { cur = cur.length > 1 ? cur.slice(0, -1) : '0'; if (cur === '-') cur = '0'; paint(); }
    };
    window.addEventListener('keydown', onKey);
    return { destroy() { window.removeEventListener('keydown', onKey); } };
  },
};
