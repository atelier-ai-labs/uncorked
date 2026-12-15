// Drinking windows, read the way a label or a critic writes them. One case after another: the first that's
// wrong stops the test, with what it expected.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseDrinkingWindow, getDrinkingWindowStatus } from '../src/lib/drinkingWindow.ts';

const in2026 = new Date('2026-06-01T12:00:00Z');
const in2029 = new Date('2029-06-01T12:00:00Z');

test('drinking windows read the way labels write them', () => {
  assert.deepEqual(parseDrinkingWindow('2024-2029'), { start: 2024, end: 2029 });
  assert.deepEqual(parseDrinkingWindow('2026+'), { start: 2026, end: null });
  assert.deepEqual(parseDrinkingWindow('Drink by 2030'), { start: -Infinity, end: 2030 });
  assert.equal(parseDrinkingWindow(''), null);
  assert.equal(parseDrinkingWindow('no idea'), null);
  assert.equal(getDrinkingWindowStatus('Drink by 2030', in2026), 'in_window');
  assert.equal(getDrinkingWindowStatus('Now - 2030', in2026), 'in_window');
  assert.equal(getDrinkingWindowStatus('2027-2035', in2026), 'opening_soon');
  assert.equal(getDrinkingWindowStatus('2032-2045', in2026), 'aging');
  assert.equal(getDrinkingWindowStatus('2018-2024', in2026), 'past');
  assert.equal(getDrinkingWindowStatus('2024-2028', in2029), 'past');
  assert.equal(getDrinkingWindowStatus('2024-2029', in2029), 'in_window'); // the last year still counts
  assert.equal(getDrinkingWindowStatus(null, in2026), 'unknown');
});
