// Renders the reel to video while developing: open reel.html?render=full or ?render=promo. The scene runs frame by frame at its own pace,
// not the clock's, and each frame goes to the dev server (vite.config.js), which hands it to render.swift to encode with the original track.
import {load, follow} from './music.js';

export const W = 1080, H = 1920, FPS = 30, STEPS = 2; // an Instagram Reel's frame and rate; the scene steps twice a frame, at the 60 a second it runs at live
// the promo is the hook (seconds into the track): the island tumbling in the silence at 2:34, caught on the chord that brings the piano back at 2:35,
// on through the loudest of the track at 2:54 to 3:03, until that phrase dies away. Its sound fades out over its last FADE seconds
export const CUTS = {full: null, promo: [154.6, 190.6]}, FADE = 1.5;

export async function record(name, {url, ready, step, draw, gl}) {
  if (!(name in CUTS)) throw new Error(`no such cut: ${name}`);
  const length = await load(url), [start, end] = CUTS[name] ?? [0, length];
  const from = Math.round(start * FPS), to = Math.floor(end * FPS); // in frames
  while (!ready()) await new Promise(r => setTimeout(r, 100)); // the hands
  const post = (path, body) => fetch(`/__render/${path}`, {method: 'POST', body}).then(async r => { if (!r.ok) throw new Error(`${path}: ${await r.text()}`); return r.json(); });
  await post(`start?${new URLSearchParams({name, from: from / FPS, to: to / FPS, fps: FPS, fade: CUTS[name] ? FADE : 0})}`);
  const pixels = new Uint8Array(W * H * 4), dt = 1 / FPS / STEPS;
  follow(0); // from the very start even for the promo, so the island and hands are where they would be by then
  for (let f = 0; f < to; f++) { // frame f shows the moment f / FPS
    if (f) for (let s = 1; s <= STEPS; s++) step(dt, (f - 1 + s / STEPS) / FPS); else step(0, 0);
    if (f < from) continue;
    draw();
    gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, pixels); // bottom row first: render.swift turns it the right way up
    await post('frame', pixels);
    if (f % FPS === 0) document.title = `Rendering ${name}: ${Math.round(100 * (f - from) / (to - from))}%`;
  }
  const {out} = await post('end');
  document.title = `Rendered ${name}`; console.log('rendered', out);
}
