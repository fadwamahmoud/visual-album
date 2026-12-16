// Listens to a whole track before it plays: how loud every pitch is at every moment, how much changes from one moment to the next, the keys that are
// played (struck notes that ring and fade, told apart from pads that swell and hold), the chords that are struck, the notes of the melody,
// and the gaps where the low end drops away. From those it works out when each hand must come and go, so they arrive on the beat.
// Plain numbers in and out: it runs in a worker (listen.worker.js), and in the tests.

export const FPS = 60, BINS = 64, KEYS = 10; // moments a second; pitches from LOW to HIGH, evenly spaced to the ear; the same gathered into one key a finger
const LOW = 55, HIGH = 9000; // hertz
const BASS = [30, 280], AIR = [2500, 9000], TUNE = [220, 1100]; // where the low end, the breath and the melody lie (hertz)
const STRUCK = 6, APART = 1; // a chord is a jump in the low end of this much (decibels), at least this long after the last (seconds)
const GONE = 16, BACK = 10, EMPTY = 2; // the sound has dropped away this far below its usual level, until it is back within this (decibels), for at least this long (seconds)
const CAUGHT = .72, FREE = .4; // how far through its reach in a hand has hold of the island, and how far through its way out it has lost it
const CLEAR = 6;
// a key note: at least PARTS overtones start together, each RISE above where it was a moment before and standing STANDS above its neighbours, and then
// fade: FADE decibels in the first 0.4 s counts it a little, FADE + SURE fully. Pads, swells and noise coming back don't fade, or don't start together
const PARTS = 3, RISE = 9, STANDS = 12, FADE = 4, SURE = 8, TOP = 5000; // how far a note stands out from what is around it to count

function transform(size) { // an in-place FFT of `size` points
  const cos = new Float64Array(size / 2), sin = new Float64Array(size / 2), swap = new Uint32Array(size), bits = Math.log2(size);
  for (let i = 0; i < size / 2; i++) { cos[i] = Math.cos(2 * Math.PI * i / size); sin[i] = -Math.sin(2 * Math.PI * i / size); }
  for (let i = 0; i < size; i++) for (let b = 0; b < bits; b++) if (i >> b & 1) swap[i] |= 1 << bits - 1 - b;
  return (re, im) => {
    for (let i = 0; i < size; i++) { const j = swap[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
    for (let half = 1; half < size; half *= 2) for (let i = 0, step = size / 2 / half; i < size; i += 2 * half) for (let k = 0; k < half; k++) {
      const a = i + k, b = a + half, c = cos[k * step], s = sin[k * step], x = re[b] * c - im[b] * s, y = re[b] * s + im[b] * c;
      re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y;
    }
  };
}

const db = power => 10 * Math.log10(power + 1e-6);
const middle = (x, at, reach) => { const part = Array.from(x.subarray(Math.max(0, at - reach), at + reach + 1)).sort((a, b) => a - b); return part[part.length >> 1]; };
const share = (x, q) => Float32Array.from(x).sort()[Math.floor((x.length - 1) * q)]; // the value that a share `q` of `x` lies below

// calls `each(i, re, im)` with the spectrum around every `hop`th sample: the left channel in `re` and the right in `im`, transformed together
function sweep(L, R, size, hop, count, each) {
  const run = transform(size), re = new Float64Array(size), im = new Float64Array(size), window = Float64Array.from({length: size}, (_, i) => .5 - .5 * Math.cos(2 * Math.PI * i / size));
  for (let f = 0; f < count; f++) {
    const from = Math.round(f * hop) - size / 2; // centred, so nothing is heard early or late
    for (let i = 0; i < size; i++) { const j = from + i; re[i] = j < 0 || j >= L.length ? 0 : L[j] * window[i]; im[i] = j < 0 || j >= L.length ? 0 : R[j] * window[i]; }
    run(re, im); each(f, re, im);
  }
}

// `pitch`: n × BINS loudnesses, each pitch against its own range over the track, 0 to 255; `change`: n, how much louder anything got since the moment before, 0 to 1;
// `strike` and `ring`: n × KEYS, from 0 to 255, how hard a key note is struck right then, and how much of it still sounds. Keys run low to high, spread so each is used about as much
export function measure(L, R, rate) {
  const n = Math.floor(L.length / rate * FPS), size = 2048, raw = new Float32Array(n * BINS), bass = new Float32Array(n), whole = new Float32Array(n), loud = new Float32Array(n), air = new Float32Array(n), pan = new Float32Array(n);
  const edges = Array.from({length: BINS + 1}, (_, i) => LOW * (HIGH / LOW) ** (i / BINS) / rate * size), k = hz => Math.round(hz / rate * size);
  const mono = new Float64Array(size / 2);
  sweep(L, R, size, rate / FPS, n, (f, re, im) => {
    let left = 0, right = 0;
    for (let i = 1; i < size / 2; i++) { // pull the two channels apart again
      const j = size - i, lr = (re[i] + re[j]) / 2, li = (im[i] - im[j]) / 2, rr = (im[i] + im[j]) / 2, ri = (re[j] - re[i]) / 2;
      left += lr * lr + li * li; right += rr * rr + ri * ri; mono[i] = (lr * lr + li * li + rr * rr + ri * ri) / 2;
    }
    const sum = ([a, b]) => { let s = 0; for (let i = k(a); i <= k(b); i++) s += mono[i]; return s; };
    for (let b = 0; b < BINS; b++) {
      let s = 0; for (let i = Math.floor(edges[b]); i < edges[b + 1]; i++) s += mono[i] * (Math.min(i + 1, edges[b + 1]) - Math.max(i, edges[b]));
      raw[f * BINS + b] = db(s / (edges[b + 1] - edges[b]));
    }
    bass[f] = db(sum(BASS)); air[f] = Math.sqrt(sum(AIR)); loud[f] = Math.sqrt(left + right); pan[f] = (right - left) / (right + left + 1e-3); whole[f] = db((left + right) / 2);
  });
  const scale = x => { const top = share(x, .99) || 1; return x.map(v => Math.min(1, v / top)); };

  const pitch = new Uint8Array(n * BINS), change = new Float32Array(n), one = new Float32Array(n);
  for (let f = 1; f < n; f++) { let up = 0; for (let b = 0; b < BINS; b++) up += Math.max(0, raw[f * BINS + b] - raw[(f - 1) * BINS + b]); change[f] = up / BINS; }
  for (let b = 0; b < BINS; b++) {
    for (let f = 0; f < n; f++) one[f] = raw[f * BINS + b];
    const quiet = share(one, .3), full = Math.max(quiet + 12, share(one, .995)); let soft = 0;
    for (let f = 0; f < n; f++) { const v = Math.max(0, Math.min(1, (one[f] - quiet) / (full - quiet))); soft += (v - soft) * (v > soft ? .7 : .3); pitch[f * BINS + b] = 255 * soft; }
  }
  return {n, length: L.length / rate, pitch, change: scale(change), ...played(L, R, rate, n), loud: scale(loud), air: scale(air), pan, hits: chords(bass), notes: melody(L, R, rate), gaps: hollows(whole, n / FPS)};
}

// the keys being played: every note struck, how hard, which key it falls on, and how long it rings
export function played(L, R, rate, n) {
  const size = 2048, hop = rate / FPS / 2, count = Math.floor(L.length / hop), at = s => Math.round(s * FPS * 2); // twice as often as the rest: attacks are quick
  const from = Math.round(60 / rate * size), to = Math.min(size / 2 - 8, Math.round(TOP / rate * size)), width = to - from + 8, D = new Float32Array(count * width);
  sweep(L, R, size, hop, count, (f, re, im) => {
    for (let i = from - 6; i < to + 2; i++) { const j = size - i, lr = re[i] + re[j], li = im[i] - im[j], rr = im[i] + im[j], ri = re[j] - re[i]; D[f * width + i - from + 6] = db((lr * lr + li * li + rr * rr + ri * ri) / 8); }
  });
  const d = (f, i) => D[f * width + i - from + 6], near = (f, i) => Math.max(d(f, i - 1), d(f, i), d(f, i + 1)), soon = at(.4), later = at(.13), fill = Math.ceil(size / 2 / hop), back = Math.max(at(.025), fill + 1); // a note takes half a window to fill it, so compare with a moment that window had not reached
  const notes = [], heard = new Float32Array(count); let last = -1e9;
  const found = f => { // the overtones that start right at frame f
    const parts = [];
    for (let i = from; i < to; i++) {
      const v = d(f, i); if (!(v > d(f, i - 1) && v >= d(f, i + 1))) continue;
      if (v - (d(f, i - 6) + d(f, i - 5) + d(f, i - 4) + d(f, i + 4) + d(f, i + 5) + d(f, i + 6)) / 6 < STANDS || v - near(f - back, i) < RISE) continue;
      let top = v; for (let g = 1; g <= fill; g++) top = Math.max(top, d(f + g, i)); // its peak, once it fills the window
      if (d(f + fill + later, i) > top + 1) continue;
      parts.push({i, v: top, fade: top - near(f + fill + soon, i)});
    }
    return parts;
  };
  for (let f = back; f < count - soon - later - fill - 1; f++) heard[f] = found(f).length;
  for (let f = back + 6; f < count - soon - later - fill - 7; f++) {
    if (heard[f] < PARTS || heard[f] < Math.max(...heard.subarray(f - 6, f + 7)) || f - last < at(.07)) continue;
    last = f;
    const parts = found(f), sure = Math.min(1, Math.max(0, (parts.reduce((s, p) => s + p.fade, 0) / parts.length - FADE) / SURE));
    if (!sure) continue;
    for (const p of parts) if (!notes.some(o => o.f === f && Math.abs(p.i - Math.round(p.i / o.i) * o.i) <= 1.5 + .02 * p.i)) notes.push({f, i: p.i, v: p.v, sure}); // its own note, not an overtone of a lower one
  }
  const strike = new Uint8Array(n * KEYS), ring = new Uint8Array(n * KEYS);
  if (!notes.length) return {strike, ring};
  const loud = Float32Array.from(notes, o => o.v).sort(), low = loud[Math.floor(loud.length * .1)], high = loud[Math.floor(loud.length * .95)] + 1e-3;
  const tones = notes.map(o => o.i).sort((a, b) => a - b), rank = i => (tones.indexOf(i) + tones.lastIndexOf(i) + 1) / 2 / tones.length; // notes of one pitch share the middle of their places
  for (const o of notes) {
    const key = Math.min(KEYS - 1, Math.floor(rank(o.i) * KEYS)), power = o.sure * Math.min(1, Math.max(.15, (o.v - low) / (high - low))), g = Math.round(o.f / 2);
    strike[g * KEYS + key] = Math.max(strike[g * KEYS + key], 255 * power);
    for (let f = o.f; f < Math.min(count, o.f + at(4)); f += 2) { // it rings until it has faded by 30 decibels
      const left = 1 - (o.v - near(f, o.i)) / 30; if (left <= 0) break;
      const h = (f >> 1) * KEYS + key; if (h < ring.length) ring[h] = Math.max(ring[h], 255 * power * Math.min(1, left));
    }
  }
  return {strike, ring};
}

// when a chord is struck, in seconds, and how hard, from 0 to 1
export function chords(bass) {
  const usual = share(bass, .75), hits = [], rise = new Float32Array(bass.length);
  for (let f = 30; f < bass.length - 12; f++) rise[f] = Math.max(...bass.subarray(f, f + 6)) - middle(bass, f - 16, 14);
  for (let f = 30; f < bass.length - 12; f++) {
    if (rise[f] < STRUCK || Math.max(...bass.subarray(f, f + 12)) < usual - BACK || rise[f] < Math.max(...rise.subarray(f - 20, f + 21)) || f - (hits.at(-1)?.f ?? -1e9) < APART * FPS) continue;
    let at = f; for (let g = f; g < f + 10; g++) if (bass[g] - bass[g - 2] > bass[at] - bass[at - 2]) at = g; // the moment it jumps
    hits.push({f: at, t: at / FPS, power: Math.min(1, .35 + (rise[f] - STRUCK) / 15)});
  }
  return hits.map(({t, power}) => ({t, power}));
}

// when the melody moves to another note, in seconds, and how high that is, from 0 to 1 over its range
function melody(L, R, rate) {
  const size = 8192, hop = rate / 15, count = Math.floor(L.length / hop), from = Math.round(TUNE[0] / rate * size), to = Math.round(TUNE[1] / rate * size), tone = new Float32Array(count), clear = new Float32Array(count);
  const power = new Float64Array(to + 2);
  sweep(L, R, size, hop, count, (f, re, im) => {
    let best = from, all = 0;
    for (let i = from - 1; i <= to + 1; i++) { const j = size - i; power[i] = Math.hypot(re[i] + re[j] + im[i] + im[j], im[i] - im[j] + re[j] - re[i]); if (i >= from && i <= to) { all += power[i]; if (power[i] > power[best]) best = i; } }
    tone[f] = 12 * Math.log2(best / from); clear[f] = power[best] / (all / (to - from + 1) + 1e-6); // in semitones
  });
  const held = tone.map((_, f) => middle(tone, f, 3)), range = 12 * Math.log2(to / from), notes = [];
  for (let f = 1, start = 0; f <= count; f++) if (f === count || Math.abs(held[f] - held[f - 1]) > .6) {
    if (f - start >= 6 && clear[start + f >> 1] > CLEAR) notes.push({t: start / 15, high: held[start + f >> 1] / range});
    start = f;
  }
  return notes;
}

// the stretches, as [from, to] in seconds, where the sound has all but gone
export function hollows(level, end) {
  const bass = level, usual = share(level, .75), gaps = []; let from = null;
  for (let f = 0; f < bass.length; f += 6) {
    const now = middle(bass, f, 45);
    if (from === null && now < usual - GONE) from = f / FPS;
    else if (from !== null && now > usual - BACK) { if (f / FPS - from >= EMPTY) gaps.push([from, f / FPS]); from = null; }
  }
  if (from !== null) gaps.push([from, end]);
  return gaps;
}

// the hands' part: visits as {side: -1 left or 1 right, from, to}: when it catches hold of the island and when it lets go; and {start, rise, hold, fall}: the reaching that takes (hands.js), all in seconds.
// They leave it to fall through every gap; otherwise one always has hold, and they take turns coming and going on the chords, or on the melody where no chord is struck
export function arrange({hits, notes, gaps, length}) {
  const HOLD = 8, AWAY = 6.2, EVERY = 3.2; // how long a hand stays and stays away at least; how far apart they move
  const first = hits[0]?.t ?? 4, falls = [[0, first], ...gaps.filter(g => g[1] > first)], visits = []; // the island falls into the piece, and the first chord catches it
  let side = -1;
  falls.forEach(([, to], i) => {
    const end = falls[i + 1]?.[0] ?? length; if (to > length - 1) return;
    if (to > end - 2) return;
    const start = hits.filter(h => h.t > to - 1.5 && h.t < Math.min(to + 3.5, end - 2)).reduce((a, b) => b.power > a.power ? b : a, {t: to, power: 0}).t, // the strongest chord about then
       moves = hits.filter(h => h.t > start && h.t < end - 4).map(h => h.t);
    for (const m of notes) if (m.t > start && m.t < end - 4 && !moves.some(t => Math.abs(t - m.t) < EVERY)) moves.push(m.t);
    const on = {}, off = {[-1]: -1e9, 1: -1e9}; let last = start;
    on[side] = start;
    for (const t of moves.sort((a, b) => a - b)) {
      if (t - last < EVERY - .5) continue;
      const other = on[-1] === undefined ? -1 : on[1] === undefined ? 1 : 0;
      if (other) { if (t - off[other] < AWAY) continue; on[other] = t; }
      else { const oldest = on[-1] < on[1] ? -1 : 1; if (t - on[oldest] < HOLD) continue; visits.push({side: oldest, from: on[oldest], to: t}); delete on[oldest]; off[oldest] = t; }
      last = t;
    }
    for (const s of [-1, 1]) if (on[s] !== undefined && on[s] < end - 1) { visits.push({side: s, from: on[s], to: end}); side = -s; } // both let go as it drops away
  });
  return visits.sort((a, b) => a.from - b.from).map(v => {
    const after = v.from - Math.max(0, ...falls.filter(f => f[0] < v.from).map(f => f[0])), rise = after < 5 && falls.some(f => Math.abs(f[1] - v.from) < 4) ? 3.6 : 5.2, fall = 4; // quicker to catch it after a short drop
    const start = v.from - CAUGHT * rise, leave = v.to - FREE * fall;
    return {...v, start, rise, hold: Math.max(0, leave - start - rise), fall};
  });
}
