// Input: drag to turn the head, scroll or pinch to zoom the lens, tap a standing tree to shatter it.
// The camera keeps its own slow path over the land; these are offsets on top of it, easing away when left alone.
// Turning the head (not moving the body) keeps the camera on the arc that trees are planted clear of.
import * as THREE from 'three';
import {warp, ground} from './land.js';
import {trees, standing, breakTree} from './trees.js';

export const look = {yaw: 0, pitch: 0, zoom: 1}; // radians left/right, radians up/down, lens scale (< 1 is closer)
const LIMIT = {yaw: .8, pitch: .3, zoomIn: .55, zoomOut: 1.15}, IDLE = 4; // seconds before the view drifts home
let idle = IDLE;

export const nudge = (yaw = 0, pitch = 0, zoom = 1) => {
  look.yaw = THREE.MathUtils.clamp(look.yaw + yaw, -LIMIT.yaw, LIMIT.yaw);
  look.pitch = THREE.MathUtils.clamp(look.pitch + pitch, -LIMIT.pitch, LIMIT.pitch);
  look.zoom = THREE.MathUtils.clamp(look.zoom * zoom, LIMIT.zoomIn, LIMIT.zoomOut);
  idle = 0;
};

export function relax(dt) { // after a few quiet seconds, ease back to the camera's own view
  if ((idle += dt) < IDLE) return;
  look.yaw = THREE.MathUtils.damp(look.yaw, 0, .8, dt); look.pitch = THREE.MathUtils.damp(look.pitch, 0, .8, dt); look.zoom = THREE.MathUtils.damp(look.zoom, 1, .8, dt);
}

export function applyLook(cam, fov) { // call after the camera has been placed and aimed for this frame
  cam.rotateOnWorldAxis(cam.up, look.yaw); cam.rotateX(look.pitch);
  cam.fov = fov * look.zoom; cam.updateProjectionMatrix(); // keeps the view offset set in size()
}

// screen-space picking: the trees are moved on the GPU, so test the trunk line (root to crown) the JS land mirror predicts
const A = new THREE.Vector3(), B = new THREE.Vector3();
function treeAt(canvas, cam, x, y) {
  const r = canvas.getBoundingClientRect(), px = v => [(v.x + 1) / 2 * r.width + r.left, (1 - v.y) / 2 * r.height + r.top];
  let best = -1, bestD = 28; // css px of slack around the trunk
  trees.forEach((tr, k) => {
    if (!standing(k)) return;
    const o = tr.userData, [mx, my] = [o.uRoot.value.x, o.uRoot.value.y], [wx, wy] = warp(mx, my), z = ground(mx, my);
    A.set(wx, wy, z).project(cam); B.set(wx, wy, z + o.uH.value * .85).project(cam);
    if (A.z > 1 || B.z > 1) return; // behind the camera
    const [ax, ay] = px(A), [bx, by] = px(B), dx = bx - ax, dy = by - ay, s = THREE.MathUtils.clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1), 0, 1);
    const d = Math.hypot(x - ax - s * dx, y - ay - s * dy);
    if (d < bestD) { bestD = d; best = k; }
  });
  return best;
}

export function interact(canvas, cam, {canPick, onChange}) {
  const down = new Map(); // pointerId -> {x, y, sx, sy}
  let pinch = 0, moved = false;
  const turn = () => cam.fov * Math.PI / 180 / canvas.clientHeight; // radians per css pixel, so a drag follows the finger

  canvas.addEventListener('pointerdown', e => {
    canvas.setPointerCapture(e.pointerId); down.set(e.pointerId, {x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY});
    if (down.size === 1) moved = false; else moved = true; // a second finger is never a tap
    pinch = 0; canvas.style.cursor = 'grabbing';
  });
  canvas.addEventListener('pointermove', e => {
    const p = down.get(e.pointerId);
    if (!p) { canvas.style.cursor = canPick() && treeAt(canvas, cam, e.clientX, e.clientY) >= 0 ? 'pointer' : 'grab'; return; } // hover
    const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
    if (Math.hypot(p.x - p.sx, p.y - p.sy) > 6) moved = true;
    if (down.size === 1) nudge(dx * turn(), dy * turn());
    else { const [a, b] = [...down.values()], d = Math.hypot(a.x - b.x, a.y - b.y); if (pinch) nudge(0, 0, pinch / d); pinch = d; } // fingers apart zoom in
    onChange();
  });
  const up = e => {
    if (!down.delete(e.pointerId)) return;
    if (e.type === 'pointerup' && !moved && down.size === 0 && canPick()) { const k = treeAt(canvas, cam, e.clientX, e.clientY); if (k >= 0) { breakTree(k); onChange(); } }
    pinch = 0; canvas.style.cursor = 'grab';
  };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('wheel', e => { e.preventDefault(); nudge(0, 0, Math.exp(e.deltaY * .001)); onChange(); }, {passive: false});
  canvas.style.cursor = 'grab';
}
