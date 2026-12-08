import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {BoxGeometry} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {HANDS, handGeometry, slice} from './hands.js';

test('each hand bakes to a finite world-space surface with its middle fingertip where it was placed', async () => {
  for (const h of HANDS) {
    const file = readFileSync(new URL(h.url)), gltf = await new GLTFLoader().parseAsync(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength), '');
    const g = handGeometry(gltf, h), p = g.attributes.position;
    assert.ok(p.array.every(Number.isFinite));
    assert.ok(g.index.array.every(i => i < p.count));
    g.computeBoundingBox();
    const near = Math.min(...Array.from({length: p.count}, (_, i) => Math.hypot(p.getX(i) - h.tip[0], p.getY(i) - h.tip[1], p.getZ(i) - h.tip[2])));
    assert.ok(near < 8, `a vertex lies near the fingertip target (${near.toFixed(1)} away)`);
    assert.ok(g.boundingBox.max.y - g.boundingBox.min.y > 60, 'the hand is huge next to the island');
  }
});

test('slice cuts a box into one closed loop per plane, every point on its plane', () => {
  const box = new BoxGeometry(2, 2, 2), pts = slice(box.attributes.position.array, box.index.array, .5);
  const ys = new Set();
  for (let i = 1; i < pts.length; i += 3) ys.add(pts[i]);
  assert.deepEqual([...ys].sort((a, b) => a - b), [-.75, -.25, .25, .75]);
  assert.equal(pts.length / 6, 4 * 8); // 4 planes × 4 sides × 2 triangles a side
});
