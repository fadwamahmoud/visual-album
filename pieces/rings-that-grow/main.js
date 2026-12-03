// Rings That Grow: renderer, camera, loop, buttons and keys. The world lives in land, trees, walkers and music; pointer input in interaction.
import * as THREE from 'three';
import './style.css';
import {TAU, LOOP, DRIFT, CAM_R, U, clock, height, makeRings} from './land.js';
import {trees, updateTrees} from './trees.js';
import {tubes, balls, walk} from './walkers.js';
import {music, hear, playTrack} from './music.js';
import {interact, nudge, relax, applyLook} from './interaction.js';

const $ = id => document.getElementById(id);
let renderer;
try { renderer = new THREE.WebGLRenderer({canvas: $('view'), antialias: true, powerPreference: 'low-power'}); }
catch (e) { $('fail').hidden = false; throw e; }

const scene = new THREE.Scene();
scene.background = new THREE.Color('#d3d7d8');
scene.add(makeRings(), ...trees, tubes, balls);
const cam = new THREE.PerspectiveCamera(40, 1, .05, 40); cam.up.set(0, 0, 1); // the land is drawn z-up

let eye = .5, fov = 40, running = !matchMedia('(prefers-reduced-motion: reduce)').matches, dirty = true;
function size() {
  const w = innerWidth, h = innerHeight;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.setSize(w, h, false);
  fov = cam.fov = 40 / Math.min(1, Math.sqrt(w / h)); // narrow screens get a wider lens so most of the land still shows
  cam.aspect = w / h;
  cam.setViewOffset(w, h, 0, 30, w, h); // lifts the view clear of the button strip; also updates the projection matrix
  dirty = true;
}
addEventListener('resize', size); size();

const label = () => $('pause').textContent = running ? 'Pause' : 'Play';
$('pause').addEventListener('click', () => { running = !running; label(); if (music.ctx) running ? music.ctx.resume() : music.ctx.suspend(); }); label();
// the plain track is never committed: it's decrypted into public/tracks/ (see the album README)
const trackUrl = '../../tracks/terminal-12.mp3';
fetch(trackUrl, {method: 'HEAD'}).then(r => { if (!r.ok) throw r.status; }).catch(() => $('track').hidden = true); // no track, no button
$('track').addEventListener('click', async () => {
  if (music.on) { music.src.stop(); return; }
  $('track').textContent = 'Listening…';
  try {
    await playTrack(trackUrl, () => $('track').textContent = 'Play track');
    if (!running) { running = true; label(); }
    $('track').textContent = 'Stop track';
  } catch (e) { console.error(e); $('track').textContent = 'Track unavailable'; }
});

const redraw = () => dirty = true;
interact(renderer.domElement, cam, {canPick: () => running, onChange: redraw});
const KEYS = {ArrowLeft: [.08, 0], ArrowRight: [-.08, 0], ArrowUp: [0, .05], ArrowDown: [0, -.05], '+': [0, 0, .9], '=': [0, 0, .9], '-': [0, 0, 1.1]};
addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey || e.altKey || e.target.closest?.('button, input, textarea')) return; // buttons keep their own Space and Enter
  if (e.key === ' ') $('pause').click();
  else if ((e.key === 'm' || e.key === 'M') && !$('track').hidden) $('track').click();
  else if (KEYS[e.key]) { nudge(...KEYS[e.key]); redraw(); }
  else return;
  e.preventDefault();
});

const timer = new THREE.Timer(); timer.connect(document); // the delta freezes while the tab is hidden
renderer.setAnimationLoop(() => {
  timer.update(); const dt = Math.min(timer.getDelta(), .1);
  if (running) { relax(dt); hear(dt); clock.t = (clock.t + dt * music.rate / LOOP * TAU) % TAU; clock.life += dt * music.rate; }
  if (!running && !dirty) return;
  dirty = false; U.uT.value = clock.t; U.uDrift.value = clock.life / DRIFT % 1 * TAU;
  walk(running ? dt * (.4 + .6 * music.rate) : 0, music.hush);
  updateTrees();
  // a low eye, a little above a walker's, swinging around the land and riding over its rises
  const az = .55 * Math.sin(clock.t), cx = CAM_R * Math.sin(az), cy = -CAM_R * Math.cos(az);
  eye += (Math.max(height(cx, cy), height(cx * .85, cy * .85)) + .5 - eye) * (running && eye !== .5 ? .08 : 1); // eased while moving, set at once when paused or on the first frame
  cam.position.set(cx, cy, eye); cam.lookAt(0, 0, .1 + .05 * Math.cos(clock.t));
  applyLook(cam, fov); // the viewer's own look-around, on top of the drifting camera
  renderer.render(scene, cam);
});
