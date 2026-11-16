import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newestFirst, oldestFirst } from '../src/order.js';

const file = (name, id, startedAt, part) => ({ name, part, session: { id, meta: { startedAt } } });

test('newer takes come before older takes', () => {
  const old = file('old', 'screen-recording-2026-11-01-100000', 1000, 1);
  const mid = file('mid', 'screen-recording-2026-11-01-110000', 2000, 1);
  const recent = file('recent', 'screen-recording-2026-11-01-120000', 3000, 1);
  const sorted = [old, recent, mid].sort(newestFirst).map((f) => f.name);
  assert.deepEqual(sorted, ['recent', 'mid', 'old']);
});

test('takes are not interleaved when part numbers overlap', () => {
  const a1 = file('a1', 'a', 1000, 1);
  const a2 = file('a2', 'a', 1000, 2);
  const b1 = file('b1', 'b', 2000, 1);
  const b2 = file('b2', 'b', 2000, 2);
  const sorted = [a1, b1, a2, b2].sort(newestFirst).map((f) => f.name);
  assert.deepEqual(sorted, ['b2', 'b1', 'a2', 'a1']);
});

test('falls back to the timestamp in the take id when startedAt is missing', () => {
  const old = { name: 'old', part: 1, session: { id: 'screen-recording-2026-11-01-100000', meta: { startedAt: 0 } } };
  const recent = { name: 'recent', part: 1, session: { id: 'screen-recording-2026-11-01-120000' } };
  assert.deepEqual([old, recent].sort(newestFirst).map((f) => f.name), ['recent', 'old']);
});

test('oldestFirst is the exact reverse', () => {
  const a = file('a', 'a', 1000, 1);
  const b = file('b', 'b', 2000, 1);
  assert.deepEqual([b, a].sort(oldestFirst).map((f) => f.name), ['a', 'b']);
});
