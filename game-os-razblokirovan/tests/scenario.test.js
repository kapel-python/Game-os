import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { matchesSignal, validateScenario } from '../src/js/core/scenario-format.js';

const demo = () => JSON.parse(readFileSync(new URL('../src/js/data/scenario.json', import.meta.url)));

test('bundled story is valid', () => assert.equal(validateScenario(demo()).id, 'demo'));
test('rejects duplicate ids, invalid actions and repeating schedule', () => {
  const a = demo(); a.events.push(a.events[0]);
  assert.throws(() => validateScenario(a), /events\[5\].id/);
  const b = demo(); b.events[0].actions = [{ type: 'wait', ms: -100 }];
  assert.throws(() => validateScenario(b), /actions/);
  const c = demo(); c.events[0].repeat = true;
  assert.throws(() => validateScenario(c), /repeat/);
});
test('rejects missing and cyclic dependencies', () => {
  const a = demo(); a.events[0].on = { type: 'after', event: 'missing', delay: 3 };
  assert.throws(() => validateScenario(a), /missing/);
  a.events[0].on.event = a.events[1].id;
  a.events[1].on = { type: 'after', event: a.events[0].id, delay: 0 };
  assert.throws(() => validateScenario(a), /циклическая/);
});
test('reply filters match only the right chat and code', () => {
  const on = { type: 'reply', chat: 'maxim', text: 'КОД 123' };
  assert.equal(matchesSignal(on, 'reply', { chat: 'maxim', text: ' код 123 ' }), true);
  assert.equal(matchesSignal(on, 'reply', { chat: 'unknown', text: 'код 123' }), false);
  assert.equal(matchesSignal(on, 'reply', { chat: 'maxim', text: 'код 1234' }), false);
});
