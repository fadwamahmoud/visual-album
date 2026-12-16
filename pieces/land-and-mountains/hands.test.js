import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {LineBasicMaterial, Matrix4, PerspectiveCamera, Vector3} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MODELS, SHALLOW, SLANT, approach, curl, edge, extent, handGeometry, nearest, pull, reach, spill} from './hands.js';
import {makeIsland} from './island.js';

const load = m => { const f = readFileSync(new URL(m.url)); return new GLTFLoader().parseAsync(f.buffer.slice(f.byteOffset, f.byteOffset + f.byteLength), ''); };

test('each hand bakes to a finite surface, fingertip at the origin and the hand trailing back along -z', async () => {
  for (const m of MODELS) {
    const gltf = await load(m); curl(gltf, m.mirror);
    const g = handGeometry(gltf, {mirror: m.mirror, tip: [0, 0, 0], reach: [0, 0, 1], palm: [0, -1, 0]}), p = g.attributes.position;
    assert.ok(p.array.every(Number.isFinite));
    assert.ok(g.index.array.every(i => i < p.count));
    g.computeBoundingBox();
    const {min, max} = g.boundingBox;
    assert.ok(max.z < 20, `little pokes past the fingertip (max z ${max.z.toFixed(1)})`);
    assert.ok(min.z < -2 * max.z, `the hand runs back along -z (min z ${min.z.toFixed(1)})`);
  }
});

test('a pressed finger closes toward the palm on its own, and the pointer tip is where the surface is', async () => {
  for (const m of MODELS) {
    const gltf = await load(m); curl(gltf, m.mirror);
    const g = handGeometry(gltf, {mirror: m.mirror, tip: [0, 0, 0], reach: [0, 0, 1], palm: [0, -1, 0]}), {position, bent, finger} = g.attributes;
    for (let f = 1; f < 5; f++) {
      const own = Array.from({length: position.count}, (_, i) => i).filter(i => finger.getX(i) === f);
      assert.ok(own.length > 100);
      assert.ok(own.reduce((most, i) => Math.min(most, bent.getY(i)), 0) < -2, `finger ${f} goes down toward the palm`);
    }
    const {tipBent, tipArced} = g.userData;
    for (const a of [-1, 1]) {
      const tip = tipBent.clone().multiplyScalar(a).addScaledVector(tipArced, a * a), v = new Vector3(), w = new Vector3(), at = i => v.fromBufferAttribute(position, i).addScaledVector(w.fromBufferAttribute(bent, i), a).addScaledVector(w.fromBufferAttribute(g.attributes.arced, i), a * a);
      assert.ok(Math.min(...Array.from({length: position.count}, (_, i) => finger.getX(i) === 1 ? at(i).distanceTo(tip) : 99)) < 2);
    }
  }
});

test('every finger curls toward the palm and keeps its length', async () => {
  for (const m of MODELS) {
    const gltf = await load(m), at = n => gltf.scene.getObjectByName(n).getWorldPosition(new Vector3());
    const measure = f => { const [k, i, d, t] = ['phalanx-proximal', 'phalanx-intermediate', 'phalanx-distal', 'tip'].map(j => at(`${f}-finger-${j}`));
      return {length: k.distanceTo(i) + i.distanceTo(d) + d.distanceTo(t), inward: (t.x - k.x) * (m.mirror ? 1 : -1)}; };
    const fingers = ['index', 'middle', 'ring', 'pinky']; gltf.scene.updateMatrixWorld(true);
    const before = fingers.map(measure); curl(gltf, m.mirror); const after = fingers.map(measure);
    fingers.forEach((f, i) => {
      assert.ok(after[i].inward > before[i].inward + .005, `${f} moved toward the palm`);
      assert.ok(Math.abs(after[i].length - before[i].length) < 1e-5, `${f} kept its length`);
    });
  }
});

test('approaches slant in across the view, never from overhead, keep apart, and stop short of the island', () => {
  const island = makeIsland(new LineBasicMaterial(), new LineBasicMaterial())[0].geometry.attributes.position.array;
  for (const swing of [-.35, 0, .35]) {
    const toCam = new Vector3(Math.sin(swing) * 84, 23, Math.cos(swing) * 84).normalize(), taken = [];
    const up = new Vector3(0, 1, 0).projectOnPlane(toCam).normalize();
    for (let i = 0; i < 100; i++) {
      const steep = i % 2 ? SLANT : SHALLOW, dir = approach(toCam, taken, steep);
      if (!dir) continue;
      assert.ok(Math.abs(dir.dot(toCam)) < .13, 'runs across the view, not toward or away from the camera');
      const slant = Math.asin(dir.clone().projectOnPlane(toCam).normalize().dot(up)) * 180 / Math.PI;
      assert.ok(slant > Math.min(...steep) - .01 && slant < Math.max(...steep) + .01, `keeps to its range of angles (${slant.toFixed(1)}°)`);
      for (const d of taken) assert.ok(d.angleTo(dir) > .89, 'keeps clear of the other hands');
      taken.push(dir);
      const far = extent(island, dir);
      assert.ok(far > 0 && far < 60);
    }
    assert.ok(taken.length >= 2, 'room for one from each side');
  }
});

test('a hand starts where its path leaves the frame, whatever the screen shape', () => {
  for (const aspect of [.46, 1.6, 2.33]) {
    const cam = new PerspectiveCamera(40, aspect, .5, 310); cam.position.set(0, 23, 84); cam.lookAt(0, -2, 0); cam.updateMatrixWorld();
    const from = new Vector3(10, 0, 0), dir = new Vector3(1, 1, 0).normalize(), d = edge(from, dir, cam);
    const out = k => { const p = from.clone().addScaledVector(dir, k).project(cam); return Math.max(Math.abs(p.x), Math.abs(p.y)); };
    assert.ok(d > 0 && d < 200); assert.ok(out(d) > 1 && out(d - 1) <= 1, `the edge is at ${d}`);
  }
});

test('spill tells a hand that is whole in the frame from one that is cut off', () => {
  const cam = new PerspectiveCamera(90, 2, .5, 310); cam.updateMatrixWorld(); // sees 10 up and 20 across at a distance of 10
  const at = (x, y) => spill([0, 0, 0], new Matrix4().makeTranslation(x, y, -10), cam);
  assert.ok(Math.abs(at(0, 0)) < 1e-6); assert.ok(Math.abs(at(-10, 2) - .5) < 1e-6); assert.ok(Math.abs(at(3, 12) - 1.2) < 1e-6);
});

test('a visit eases in, holds fully in, eases out, and is out before and after', () => {
  const v = {rise: 4, hold: 2, fall: 5};
  for (const t of [-1, 0, 11, 20]) assert.equal(reach(t, v), 0);
  for (const t of [2, 8]) assert.ok(reach(t, v) > 0 && reach(t, v) < 1);
  assert.equal(reach(4.5, v), 1);
  for (let t = 0; t < 4; t += .1) assert.ok(reach(t + .1, v) >= reach(t, v), 'never pulls back while reaching in');
});

test('the pull starts only once a hand is close, is full when it is in, and lands on the nearest point of the island', () => {
  assert.equal(pull(0), 0); assert.equal(pull(.7), 0); assert.equal(pull(1), 1);
  assert.ok(pull(.85) > 0 && pull(.85) < 1);
  assert.deepEqual(nearest([0, 0, 0, 5, 0, 0, 0, 9, 0], new Vector3(6, 1, 0)).toArray(), [5, 0, 0]);
});
