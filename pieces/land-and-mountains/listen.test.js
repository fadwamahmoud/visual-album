import test from 'node:test';
import assert from 'node:assert/strict';
import {measure, arrange, KEYS, FPS} from './listen.js';

// half a minute: low chords struck over a drone and a little noise; the low end drops away from 14 to 20 seconds, and a high note sounds from 8 to 9 on the right only
const RATE = 22050, CHORDS = [4, 8, 12, 20, 24], N = 30 * RATE, left = new Float32Array(N), right = new Float32Array(N);
for (let i = 0; i < N; i++) {
  const t = i / RATE, since = t - (CHORDS.findLast(c => c <= t) ?? t), noise = .02 * (Math.sin(i * i * .37) + Math.sin(i * i * .0917));
  const low = t > 14 && t < 20 ? 0 : (.1 + .4 * Math.min(1, since / .02) * Math.exp(-since * .6)) * Math.sin(2 * Math.PI * 110 * t);
  left[i] = low + noise; right[i] = low + noise + .2 * Math.min(1, Math.max(0, t - 8) / .02) * (t < 9) * Math.sin(2 * Math.PI * 7000 * t);
}
const map = measure(left, right, RATE);

test('hears the chords, on time, and where the low end drops away', () => {
  assert.equal(map.hits.length, CHORDS.length);
  map.hits.forEach((h, i) => assert.ok(Math.abs(h.t - CHORDS[i]) < .06, `${CHORDS[i]} heard at ${h.t}`));
  assert.equal(map.gaps.length, 1);
  const [from, to] = map.gaps[0];
  assert.ok(Math.abs(from - 14) < 1 && Math.abs(to - 20) < 1, `${from} to ${to}`);
});

test('fingers get key notes only: struck notes that ring and fade, not a pad swelling and holding on the same pitch', () => {
  // a pad on 220 Hz swells in at 1 s and holds; struck notes at 4 s (110 Hz), 6 s (440 Hz) and 8 s (880 Hz), each a stack of overtones that fades
  const n = 11 * RATE, l = new Float32Array(n), tone = (f, t) => [1, .6, .4, .3, .2].reduce((s, a, h) => s + a * Math.sin(2 * Math.PI * f * (h + 1) * t), 0);
  for (let i = 0; i < n; i++) {
    const t = i / RATE; l[i] = .03 * Math.min(1, Math.max(0, t - 1) / .6) * tone(220, t) + .005 * Math.sin(i * i * .37);
    for (const [at, f] of [[4, 110], [6, 440], [8, 880]]) if (t >= at) l[i] += .08 * Math.min(1, (t - at) / .004) * Math.exp(-(t - at) * 3) * tone(f, t);
  }
  const {strike, ring} = measure(l, l, RATE), hits = [];
  strike.forEach((v, j) => v && hits.push({t: Math.floor(j / KEYS) / FPS, key: j % KEYS}));
  for (const at of [4, 6, 8]) assert.ok(hits.some(h => Math.abs(h.t - at) < .05), `the note at ${at} s is heard (${hits.map(h => h.t).join(' ')})`);
  assert.ok(!hits.some(h => h.t < 3.9), 'the pad strikes no key');
  const key = at => Math.min(...hits.filter(h => Math.abs(h.t - at) < .05).map(h => h.key));
  assert.ok(key(4) < key(6) && key(6) < key(8), 'higher notes fall on higher keys');
  const rings = (at, after) => ring[Math.round((at + after) * FPS) * KEYS + key(at)];
  assert.ok(rings(6, .1) > rings(6, .6) && rings(6, .6) > 0, 'a note rings on and fades');
});

test('hands catch the island on a chord, take turns, and leave it to fall through the gap', () => {
  const visits = arrange({...map, notes: Array.from({length: 60}, (_, i) => ({t: i * 1.3 + .5})), length: 80, gaps: [[14, 20], [70, 80]]});
  const at = t => visits.filter(v => v.from <= t && t < v.to), after = visits.filter(v => v.from >= 14);
  assert.ok(CHORDS.some(c => Math.abs(c - visits[0].from) < .06) && Math.abs(after[0].from - 20) < .06);
  for (let t = 0; t < 80; t += .1) {
    const now = at(t), falling = t < 3.9 || t > 14.1 && t < 19.9 || t > 70.1;
    if (falling) assert.equal(now.length, 0, `nobody has it at ${t}`);
    else if (t > 4.1 && t < 13.9 || t > 20.1 && t < 69.9) assert.ok(now.length, `somebody has it at ${t}`);
    assert.equal(new Set(now.map(v => v.side)).size, now.length, `one hand a side at ${t}`);
  }
  for (const v of visits) assert.ok(v.start < v.from && v.start + v.rise + v.hold + v.fall > v.to, 'it sets off before it arrives and is still leaving after it lets go');
});
