// Land and Mountains: renderer, camera, resize and the loop. The shape lives in shape.js; the geometry in island.js, clouds.js and hands.js.
import * as THREE from 'three';
import './style.css';
import {makeIsland} from './island.js';
import {makeClouds} from './clouds.js';
import {makeHands} from './hands.js';

const GROUND = '#d3d7d8', INK = '#15191c', FOG_NEAR = 150, FOG_FAR = 380;
const CAM_R = 190, CAM_Y = 45, LOOK_Y = 16; // the camera stands well back, so the hands show whole and the island small beneath them
const $ = id => document.getElementById(id);
let renderer;
try { renderer = new THREE.WebGLRenderer({canvas: $('view'), antialias: true, powerPreference: 'low-power'}); }
catch (e) { $('fail').hidden = false; throw e; }

const scene = new THREE.Scene();
scene.background = new THREE.Color(GROUND);
scene.fog = new THREE.Fog(GROUND, FOG_NEAR, FOG_FAR); // distance fades the ink into the ground colour
const ink = new THREE.LineBasicMaterial({color: INK}); // one material for every line
// one depth-only material for every fill: it hides the lines behind a surface and never touches the colour
const occluder = new THREE.MeshBasicMaterial({colorWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1});
scene.add(...makeIsland(ink, occluder), makeClouds(ink));
scene.matrixWorldAutoUpdate = false; // nothing in the scene moves, only the camera, so skip the per-frame matrix walk

// far stops where the fog has already hidden everything, which also keeps depth precision for the island
const cam = new THREE.PerspectiveCamera(40, 1, .5, FOG_FAR + 10);
let dirty = true;
function size() {
  const w = innerWidth, h = innerHeight;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.setSize(w, h, false);
  cam.fov = Math.max(40, THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(.39) / (w / h)))); // keeps ~45° across, so narrow screens still fit the whole scene
  cam.aspect = w / h; cam.updateProjectionMatrix();
  dirty = true;
}
addEventListener('resize', size); size();

// the hands load while the island is already on screen; if they fail, the island stays
makeHands(ink, occluder).then(hands => { scene.add(...hands); dirty = true; }, e => console.error('The hands could not load', e));

// a slow swing around the island and the hands; with reduced motion the view holds still and draws only when it must
const still = matchMedia('(prefers-reduced-motion: reduce)');
still.addEventListener('change', () => dirty = true);
const timer = new THREE.Timer(); timer.connect(document);
renderer.setAnimationLoop(() => {
  timer.update();
  if (still.matches && !dirty) return;
  dirty = false;
  const a = still.matches ? 0 : .35 * Math.sin(timer.getElapsed() * .03);
  cam.position.set(Math.sin(a) * CAM_R, CAM_Y, Math.cos(a) * CAM_R); cam.lookAt(0, LOOK_Y, 0);
  renderer.render(scene, cam);
});
