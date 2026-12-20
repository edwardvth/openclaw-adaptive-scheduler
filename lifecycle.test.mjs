import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { transition } from './lifecycle.mjs';

const VALID = [
  ['queued', 'reserve', 'reserved'],
  ['reserved', 'start', 'running'],
  ['reserved', 'expire', 'queued'],
  ['running', 'activity', 'paused'],
  ['paused', 'idle', 'running'],
  ['running', 'lost', 'uncertain'],
  ['paused', 'lost', 'uncertain'],
  ['uncertain', 'found', 'paused'],
  ['uncertain', 'stopped', 'done'],
  ['running', 'finish', 'done'],
  ['paused', 'finish', 'done'],
  ['queued', 'cancel', 'done'],
  ['reserved', 'cancel', 'done'],
];

describe('transition', () => {
  it('handles all valid transitions', () => {
    for (const [state, event, expected] of VALID) {
      assert.equal(transition(state, event), expected);
    }
  });

  it('throws on invalid state/event pairs', () => {
    const invalid = [
      ['queued', 'start'],
      ['queued', 'finish'],
      ['reserved', 'activity'],
      ['running', 'cancel'],
      ['running', 'idle'],
      ['paused', 'cancel'],
      ['uncertain', 'finish'],
      ['uncertain', 'cancel'],
      ['done', 'reserve'],
      ['done', 'cancel'],
      ['unknown', 'reserve'],
      ['queued', 'unknown'],
      [null, 'reserve'],
      ['queued', undefined],
      [123, 'reserve'],
    ];
    for (const [state, event] of invalid) {
      assert.throws(() => transition(state, event));
    }
  });

  it('throws on prototype keys', () => {
    const protoKeys = ['__proto__', 'constructor', 'toString', 'valueOf', 'hasOwnProperty'];
    for (const key of protoKeys) {
      assert.throws(() => transition(key, 'reserve'));
      assert.throws(() => transition('queued', key));
      assert.throws(() => transition(key, key));
    }
  });
});
