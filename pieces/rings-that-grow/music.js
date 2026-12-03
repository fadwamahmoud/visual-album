// Music: the track is measured once when it loads (band envelopes and bass hits), then read in step with playback.
import {U} from './land.js';
import {shatter} from './trees.js';

export const music = {on: false, hush: false, low: 0, high: 0, full: 0, rate: 1};

export function pickHits(low, fr) { // strong, rising bass peaks, at least a second apart; returns seconds
  const hits = [];
  for (let i = 8, last = -1e9; i < low.length - 1; i++)
    if (low[i] > .45 && low[i] >= low[i - 1] && low[i] >= low[i + 1] && low[i] - low[i - 8] > .15 && i - last > fr) { hits.push(i / fr); last = i; }
  return hits;
}

async function listen(audio) { // envelopes of the low end, the high end and the whole, each scaled to 0..1
  const band = async (type, freq) => { const oc = new OfflineAudioContext(1, audio.length, audio.sampleRate), s = oc.createBufferSource(); s.buffer = audio;
    let node = s; if (type) { node = oc.createBiquadFilter(); node.type = type; node.frequency.value = freq; s.connect(node); } node.connect(oc.destination); s.start();
    const x = (await oc.startRendering()).getChannelData(0), hop = 1024, e = new Float32Array(Math.floor(x.length / hop)); let mx = 1e-6;
    for (let i = 0; i < e.length; i++) { let q = 0; for (let j = 0; j < hop; j++) q += x[i * hop + j] ** 2; e[i] = Math.sqrt(q / hop); mx = Math.max(mx, e[i]); }
    return e.map(v => v / mx); };
  const [low, high, full] = await Promise.all([band('lowpass', 150), band('highpass', 5000), band()]), fr = audio.sampleRate / 1024;
  return {fr, low, high, full, hits: pickHits(low, fr)};
}

export async function playTrack(url, onEnd) { // throws if the track can't be fetched or decoded
  music.ctx ||= new AudioContext(); await music.ctx.resume();
  if (!music.audio) {
    const r = await fetch(url); if (!r.ok) throw new Error(`track: HTTP ${r.status}`);
    music.audio = await music.ctx.decodeAudioData(await r.arrayBuffer()); music.map = await listen(music.audio);
  }
  music.src = music.ctx.createBufferSource(); music.src.buffer = music.audio; music.src.connect(music.ctx.destination);
  music.src.onended = () => { music.on = false; music.hush = false; onEnd(); };
  music.src.start(); music.t0 = music.ctx.currentTime; music.next = 0; music.on = true;
}

export function hear(dt) { // follow the music, or settle back to the land's own pace when there is none
  const k = (a, b) => 1 - Math.exp(-dt * (b > a ? 14 : 2.5)); // quick to rise, slow to fall
  let low = 0, high = 0, full = .6;
  if (music.on) {
    const m = music.map, pos = music.ctx.currentTime - music.t0, i = Math.min(m.low.length - 1, Math.max(0, Math.floor(pos * m.fr)));
    low = m.low[i]; high = m.high[i]; full = m.full[i];
    while (music.next < m.hits.length && m.hits[music.next] <= pos) { shatter(); music.next++; }
  }
  music.low += (low - music.low) * k(music.low, low); music.high += (high - music.high) * k(music.high, high); music.full += (full - music.full) * k(music.full, full);
  music.hush = music.on && music.full < .03; // in the silences the walkers stand still
  const rate = music.on ? .35 + 1.1 * music.full : 1; music.rate += (rate - music.rate) * Math.min(1, dt * 1.5); // loud passages hurry the land, quiet ones slow it
  U.uRelief.value = 1 + .8 * music.low; U.uBreath.value = 1 + 1.6 * music.high;
}
