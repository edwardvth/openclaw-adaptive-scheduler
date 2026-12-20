import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rank } from './rank.mjs';

const W = { ram: 1, slots: 1, cpu: 1 };

test('sorts by descending weighted score', () => {
  const hosts = [
    { id: 'a', headroom: 1024, slots: 1, cpu: 50 }, // 0 + 1 + 0.5 = 1.5
    { id: 'b', headroom: 4096, slots: 0, cpu: 0 }, // 3 + 0 + 1 = 4
    { id: 'c', headroom: 0, slots: 5, cpu: 100 }, // -1 + 5 + 0 = 4 (ties b)
  ];
  const out = rank(hosts, 1024, W);
  assert.deepEqual(out.map((r) => r.id), ['b', 'c', 'a']);
  assert.equal(out[0].score, 4);
  assert.equal(out[2].score, 1.5);
});

test('ties broken by ascending ASCII id', () => {
  const hosts = [
    { id: 'b', headroom: 0, slots: 1, cpu: 0 },
    { id: 'B', headroom: 0, slots: 1, cpu: 0 },
    { id: 'a', headroom: 0, slots: 1, cpu: 0 },
  ];
  assert.deepEqual(rank(hosts, 0, W).map((r) => r.id), ['B', 'a', 'b']);
});

test('score formula uses MiB/1024 for ram and cpu percent', () => {
  const [r] = rank([{ id: 'x', headroom: 3072, slots: 2, cpu: 25 }], 1024, { ram: 2, slots: 3, cpu: 4 });
  // 2*(2048)/1024 + 3*2 + 4*0.75 = 4 + 6 + 3
  assert.equal(r.score, 13);
});

test('returns a new array and does not mutate inputs', () => {
  const hosts = [
    { id: 'b', headroom: 0, slots: 1, cpu: 0 },
    { id: 'a', headroom: 0, slots: 2, cpu: 0 },
  ];
  const snapshot = JSON.stringify(hosts);
  const out = rank(hosts, 0, W);
  assert.notEqual(out, hosts);
  assert.equal(JSON.stringify(hosts), snapshot);
  assert.deepEqual(Object.keys(out[0]).sort(), ['id', 'score']);
});

test('empty hosts yields empty array', () => {
  assert.deepEqual(rank([], 0, W), []);
});

test('rejects duplicate ids', () => {
  const hosts = [
    { id: 'a', headroom: 0, slots: 1, cpu: 0 },
    { id: 'a', headroom: 1, slots: 1, cpu: 0 },
  ];
  assert.throws(() => rank(hosts, 0, W), RangeError);
});

test('rejects invalid weights', () => {
  const h = [{ id: 'a', headroom: 0, slots: 1, cpu: 0 }];
  assert.throws(() => rank(h, 0, { ram: -1, slots: 1, cpu: 1 }), RangeError);
  assert.throws(() => rank(h, 0, { ram: Infinity, slots: 1, cpu: 1 }), RangeError);
  assert.throws(() => rank(h, 0, { ram: NaN, slots: 1, cpu: 1 }), RangeError);
  assert.throws(() => rank(h, 0, { ram: 0, slots: 0, cpu: 0 }), RangeError);
  assert.throws(() => rank(h, 0, { ram: 1, slots: 1 }), RangeError);
  assert.throws(() => rank(h, 0, null), TypeError);
});

test('rejects invalid hosts and need', () => {
  assert.throws(() => rank({}, 0, W), TypeError);
  assert.throws(() => rank([{ id: '', headroom: 0, slots: 1, cpu: 0 }], 0, W), TypeError);
  assert.throws(() => rank([{ id: 'a', headroom: NaN, slots: 1, cpu: 0 }], 0, W), TypeError);
  assert.throws(() => rank([{ id: 'a', headroom: 0, slots: -1, cpu: 0 }], 0, W), RangeError);
  assert.throws(() => rank([{ id: 'a', headroom: 0, slots: 1, cpu: 'x' }], 0, W), TypeError);
  assert.throws(() => rank([null], 0, W), TypeError);
  assert.throws(() => rank([], Infinity, W), TypeError);
});

test('rejects non-finite computed score', () => {
  const h = [{ id: 'a', headroom: Number.MAX_VALUE, slots: 0, cpu: 0 }];
  assert.throws(() => rank(h, -Number.MAX_VALUE, { ram: 1e308, slots: 0, cpu: 0 }), RangeError);
});
