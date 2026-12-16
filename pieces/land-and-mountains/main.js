// Land and Mountains: renderer, camera, resize and the loop. The shape lives in shape.js; the geometry in island.js, clouds.js and hands.js; the hands' pull on its lines in field.js, and on the island itself, and its falls, in tug.js; the air rushing past in streaks.js. The track is measured in listen.js and played in music.js.
import * as THREE from 'three';
import './style.css';
import {makeIsland} from './island.js';
import {makeClouds} from './clouds.js';
import {makeStreaks} from './streaks.js';
import {makeHands} from './hands.js';
import {makeField, charged, splash} from './field.js';
import {makeTug, haul, strike, stir} from './tug.js';
import {sound, hear, play, stop, pause} from './music.js';

const GROUND = '#d3d7d8', INK = '#15191c', FOG_NEAR = 70, FOG_FAR = 300;
const CAM_R = 84, CAM_Y = 23, LOOK_Y = -2; // the camera stands close, so the island fills most of the frame and the hands only just fit in around it
const HOVER = 1.6, TILT = .014; // how far the island floats up and down, and how much it rocks (radians)
const SOAR = 4, LEAN = .07, CRACKLE = 1.6, KEY = .7; // how far the melody carries the island up and down from low to high; how much it leans toward the louder side (radians); how much any change in the sound flares the static; how big a ring a key note sends out from the hand that holds the island
const PIVOT = new THREE.Vector3(0, -8, 0), AWAY = new THREE.Vector3(0, -2, -24), TOSS = 3; // the island tumbles about its middle; a fall takes it this much farther off, so all of it fits in the frame whichever way up, and tosses it about this far
const $ = id => document.getElementById(id);
const RENDER = import.meta.env.DEV && new URLSearchParams(location.search).get('render'); // reel.html?render=full or promo, while developing: renders the reel to video (render.js)
let renderer;
try { renderer = new THREE.WebGLRenderer({canvas: $('view'), antialias: true, powerPreference: 'low-power'}); }
catch (e) { $('fail').hidden = false; throw e; }

const scene = new THREE.Scene();
scene.background = new THREE.Color(GROUND);
scene.fog = new THREE.Fog(GROUND, FOG_NEAR, FOG_FAR); // distance fades the ink into the ground colour
const line = new THREE.LineBasicMaterial({vertexColors: true}); // the island's lines, shaded by its light and charged by the field
// a depth-only material for the island's fill: it hides the lines behind a surface and never touches the colour
const occluder = new THREE.MeshBasicMaterial({colorWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1});
const field = makeField(), tug = makeTug(); // where the hands pull on the island's lines, and how that drags the island about
const island = new THREE.Group().add(...makeIsland(charged(line, field), occluder, INK, GROUND));
scene.add(island, makeClouds(scene.fog, INK, tug.travel, tug.sky), makeStreaks(scene.fog, INK, tug.sky, CAM_R));
scene.matrixWorldAutoUpdate = false; // only the island moves (the hands move through their instance matrices), and the loop updates it, so skip the per-frame matrix walk

// far stops where the fog has already hidden everything, which also keeps depth precision for the island
const cam = new THREE.PerspectiveCamera(40, 1, .5, FOG_FAR + 10);
let dirty = true;
if (RENDER) $('view').style.cssText = 'width:1080px;height:1920px'; // a video frame: one pixel for each of its own
function size() {
  const w = $('view').clientWidth, h = $('view').clientHeight;
  renderer.setPixelRatio(RENDER ? 1 : Math.min(devicePixelRatio, 2)); renderer.setSize(w, h, false);
  // at least 40° up and down and ~48° across, so narrow screens still fit the whole island; the two blend where they meet, as squarish screens have the least room for the hands
  cam.fov = THREE.MathUtils.radToDeg(2 * Math.atan((Math.tan(Math.PI / 9) ** 6 + (Math.tan(.42) / (w / h)) ** 6) ** (1 / 6)));
  cam.aspect = w / h; cam.updateProjectionMatrix();
  dirty = true;
}
addEventListener('resize', size); size();

// the hands load while the island is already on screen; if they fail, the island stays
let hands = null;
makeHands(scene.fog, INK, island, field, tug).then(async h => {
  await renderer.compileAsync(h.object, cam, scene); // in the background, so the hover doesn't hitch when they appear
  hands = h; scene.add(h.object); dirty = true;
}, e => console.error('The hands could not load', e));

// the two words below: the track, and a pause for everything. With reduced motion it starts paused, and draws only when it must
let running = !!RENDER || !matchMedia('(prefers-reduced-motion: reduce)').matches;
const label = () => $('pause').textContent = running ? 'Pause' : 'Play';
$('pause').addEventListener('click', () => { running = !running; label(); pause(!running); }); label();
// the plain track is never committed: it's decrypted into public/tracks/ (see the album README)
const trackUrl = '../../tracks/blink-and-you-will.m4a';
fetch(trackUrl, {method: 'HEAD'}).then(r => { if (!r.ok) throw r.status; }).catch(() => $('track').hidden = true); // no track, no button
let listening = false;
$('track').addEventListener('click', async () => {
  if (listening) return;
  if (sound.on) { pause(false); stop(); return; } // a paused track can't end
  listening = true; $('track').textContent = 'Listening…';
  try {
    await play(trackUrl, () => $('track').textContent = 'Play track');
    if (!running) { running = true; label(); }
    $('track').textContent = 'Stop track';
  } catch (e) { console.error(e); $('track').textContent = 'Track unavailable'; }
  listening = false;
});
addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey || e.altKey || e.repeat || e.target.closest?.('button')) return; // buttons keep their own Space and Enter
  if (e.key === ' ') $('pause').click();
  else if (e.key.toLowerCase() === 'm' && !$('track').hidden) $('track').click();
  else return;
  e.preventDefault();
});

// the island hovers, and the view swings slowly around it while the hands come and go, all in step with the track when it plays
const at = new THREE.Vector3(), timer = new THREE.Timer(); timer.connect(document);
let t = 0;
// moves everything on by `dt` seconds; `when` is where in the track that is, when rendering
function step(dt, when) {
  const a = .35 * Math.sin((t += dt) * .03);
  if (running) hear(dt, when);
  if (sound.hit) { const g = strike(tug, sound.hit); if (g) splash(field, g.foot, sound.hit); }
  else if (sound.played) { const g = tug.grips.reduce((a, b) => b.pull > a.pull ? b : a); if (g.pull) splash(field, g.foot, KEY * sound.played); }
  stir(tug, sound.change);
  for (const ring of field.uRing.value) ring.z += dt;
  field.uStatic.value = THREE.MathUtils.lerp(1, .3 + 1.5 * sound.air + 1.2 * tug.jolt + CRACKLE * sound.change, sound.level);
  haul(tug, dt, sound);
  const held = 1 - tug.sky.y, away = 1 - held * tug.roll.w ** 8; // it comes near again only as it is righted, or its corners would leave the frame
  island.position.set(0, HOVER * Math.sin(t * .7) + SOAR * (sound.tune - .5) * held, 0).add(tug.shift).add(tug.shake);
  island.rotation.set(TILT * Math.sin(t * .43) + tug.turn.x, tug.turn.y, TILT * Math.sin(t * .53) + tug.turn.z - LEAN * sound.pan * held);
  island.quaternion.premultiply(tug.roll);
  island.position.add(PIVOT).sub(at.copy(PIVOT).applyQuaternion(tug.roll))
    .addScaledVector(at.copy(AWAY).applyAxisAngle(THREE.Object3D.DEFAULT_UP, a), away)
    .addScaledVector(at.set(Math.sin(t * 1.1), Math.sin(t * 1.7 + 1), Math.sin(t * .9 + 2)), TOSS * tug.sky.y);
  island.updateMatrixWorld();
  cam.position.set(Math.sin(a) * CAM_R, CAM_Y, Math.cos(a) * CAM_R); cam.lookAt(0, LOOK_Y, 0);
  if (hands) hands.update(dt, cam, sound);
}
if (RENDER) import('./render.js').then(r => r.record(RENDER, {url: trackUrl.replace(/m4a$/, 'wav'), ready: () => hands, step, draw: () => renderer.render(scene, cam), gl: renderer.getContext()}));
else renderer.setAnimationLoop(time => {
  timer.update(time); // the frame's own timestamp: evenly spaced, so motion is too
  if (!running && !dirty) return;
  dirty = false;
  step(running ? Math.min(timer.getDelta(), .1) : 0); // capped, so a long stall doesn't fling hands through whole visits
  renderer.render(scene, cam);
});
