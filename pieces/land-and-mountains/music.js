// Plays the track, and says what is sounding at this very moment. The whole track is measured once, off the main thread (listen.js); while it plays,
// `hear` reads those measurements in step with the sound and the rest of the scene follows `sound`.
import * as THREE from 'three';
import {FPS, BINS, KEYS} from './listen.js';

export const PAST = 256; // moments of the spectrum kept for the land to show
const SKIP = .5; // after a longer break than this (seconds), what was missed stays missed

export const sound = {
  on: false, at: 0, // playing or paused midway; how far into the track (seconds)
  loud: .5, air: .5, pan: 0, tune: .5, // how loud; how much breath; more to the left (-1) or the right (1); how high the melody is. All from 0 to 1 unless said
  keys: new Float32Array(KEYS), struck: new Float32Array(KEYS), // how much of each key's note still rings, low to high, and how hard each was struck since the last frame: 0 unless keys play
  played: 0, change: 0, // how hard the hardest key was struck, and how much anything at all got louder, since the last frame
  hit: 0, visits: null, // how hard a chord was struck since the last frame; the hands' part in the music, while it plays
  level: 0, // how much the scene follows the music: eases in and out
};
// the spectrum's last moments: low to high across, the newest in row `uRow`
export const heard = {uHeard: {value: new THREE.DataTexture(new Uint8Array(BINS * PAST), BINS, PAST, THREE.RedFormat)}, uRow: {value: 0}, uSing: {value: 0}};
Object.assign(heard.uHeard.value, {magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter, wrapT: THREE.RepeatWrapping, needsUpdate: true});

let ctx, audio, map, source, began, frame, hit, note, row = 0, owed = 0;

const measured = track => new Promise((resolve, reject) => {
  const worker = new Worker(new URL('./listen.worker.js', import.meta.url), {type: 'module'}), done = act => e => { worker.terminate(); act(e.data ?? e); };
  worker.onmessage = done(resolve); worker.onerror = done(reject);
  const left = track.getChannelData(0).slice(), right = track.getChannelData(track.numberOfChannels > 1 ? 1 : 0).slice();
  worker.postMessage({left, right, rate: track.sampleRate}, [left.buffer, right.buffer]);
});

// fetches, decodes and measures the track, once; returns its length in seconds. Throws if it can't be fetched or decoded
export async function load(url) {
  ctx ||= new AudioContext();
  if (!map) {
    const r = await fetch(url); if (!r.ok) throw new Error(`track: HTTP ${r.status}`);
    const decoded = await ctx.decodeAudioData(await r.arrayBuffer());
    map = await measured(decoded); audio = decoded;
  }
  return map.length;
}
// follows the track from `from` seconds without playing it: `hear` is then told where it is (for rendering to video)
export function follow(from = 0) {
  frame = Math.floor(from * FPS); hit = map.hits.findIndex(h => h.t >= from); note = map.notes.findIndex(n => n.t >= from);
  Object.assign(sound, {on: true, at: from, visits: map.visits});
}
export async function play(url, onEnd, from = 0) {
  await load(url); await ctx.resume();
  source = ctx.createBufferSource(); source.buffer = audio; source.connect(ctx.destination);
  source.onended = () => { sound.on = false; sound.visits = null; onEnd(); };
  source.start(0, from); began = ctx.currentTime - from;
  follow(from);
}
export const stop = () => source.stop();
export const pause = paused => { if (ctx) paused ? ctx.suspend() : ctx.resume(); };

// brings `sound` up to this moment, `dt` seconds after the last; `at`, if given, is where in the track that is (see `follow`)
export function hear(dt, at) {
  const {damp} = THREE.MathUtils, ease = (key, to, up, down = up) => sound[key] = damp(sound[key], to, to > sound[key] ? up : down, dt);
  const {data} = heard.uHeard.value.image, write = values => { row = (row + 1) % PAST; values ? data.set(values, row * BINS) : data.fill(0, row * BINS, (row + 1) * BINS); };
  sound.struck.fill(0); sound.hit = sound.played = sound.change = 0;
  ease('level', sound.on ? 1 : 0, 2);
  if (sound.on) {
    sound.at = at ?? Math.max(0, ctx.currentTime - began - (ctx.outputLatency || ctx.baseLatency || 0)); // what is leaving the speakers now, not what was just handed to them
    const now = Math.min(map.n - 1, Math.floor(sound.at * FPS)), missed = now - frame > SKIP * FPS;
    for (let f = Math.max(frame + 1, now - PAST + 1); f <= now; f++) {
      write(map.pitch.subarray(f * BINS, (f + 1) * BINS));
      if (missed) continue;
      for (let k = 0; k < KEYS; k++) sound.struck[k] = Math.max(sound.struck[k], map.strike[f * KEYS + k] / 255);
      sound.change = Math.max(sound.change, map.change[f]);
    }
    frame = Math.max(frame, now);
    while (hit >= 0 && map.hits[hit]?.t <= sound.at) { if (!missed) sound.hit = map.hits[hit].power; hit++; }
    while (note >= 0 && map.notes[note]?.t <= sound.at) sound.next = map.notes[note++].high;
    sound.played = Math.max(...sound.struck);
    ease('loud', map.loud[now], 40, 10); ease('air', map.air[now], 40, 12); ease('pan', map.pan[now], 8); ease('tune', sound.next ?? .5, 1.6);
    for (let k = 0; k < KEYS; k++) sound.keys[k] = damp(sound.keys[k], map.ring[now * KEYS + k] / 255, 40, dt);
  } else {
    for (owed = Math.min(owed + dt * FPS, PAST); owed >= 1; owed--) write(null); // the last of it runs out across the land
    ease('loud', .5, 1); ease('air', .5, 1); ease('pan', 0, 1); ease('tune', .5, 1);
    for (let k = 0; k < KEYS; k++) sound.keys[k] = damp(sound.keys[k], 0, 3, dt);
  }
  heard.uRow.value = row; heard.uSing.value = sound.level; heard.uHeard.value.needsUpdate = true;
}
