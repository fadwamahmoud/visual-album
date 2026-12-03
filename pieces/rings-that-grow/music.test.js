import test from 'node:test';
import assert from 'node:assert/strict';
import {pickHits} from './music.js';

test('pickHits keeps strong rising bass peaks at least a second apart', () => {
  const fr = 44100 / 1024, low = new Float32Array(1000);
  low[100] = .9;  // hit
  low[120] = .95; // too soon after the last one
  low[200] = .4;  // too quiet
  low[300] = .8;  // hit
  assert.deepEqual(pickHits(low, fr), [100 / fr, 300 / fr]);
});
