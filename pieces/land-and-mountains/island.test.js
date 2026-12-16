import test from 'node:test';
import assert from 'node:assert/strict';
import {LineBasicMaterial} from 'three';
import {makeIsland} from './island.js';
import {puffs} from './clouds.js';
import {rim, CLOUD_Y} from './shape.js';

test('island geometry is finite and every index points at a real vertex', () => {
  const [fill, lines] = makeIsland(new LineBasicMaterial());
  const pos = fill.geometry.attributes.position;
  assert.equal(lines.geometry.attributes.position, pos); // shared, so it uploads once
  assert.ok(pos.array.every(Number.isFinite));
  assert.equal(lines.geometry.attributes.color.count, pos.count); // every line point has its shade
  for (const g of [fill.geometry, lines.geometry]) assert.ok(g.index.array.every(i => i < pos.count));
});

test('the rock meets the land at the rim and hangs below it everywhere inside', () => {
  const pos = makeIsland(new LineBasicMaterial())[0].geometry.attributes.position, GRID = (pos.count - 361) / 2; // the top's points, then the rock's under them, then the outline
  let deepest = 0;
  for (let i = 0; i < GRID; i++) {
    const x = pos.getX(i), z = pos.getZ(i), q = Math.hypot(x, z) / rim(Math.atan2(z, x)), thick = pos.getY(i) - pos.getY(GRID + i);
    assert.ok(pos.getX(GRID + i) === x && pos.getZ(GRID + i) === z);
    if (q > .9999) assert.ok(Math.abs(thick) < .01, 'closed at the rim');
    else assert.ok(thick > 0, `solid at ${x.toFixed(1)}, ${z.toFixed(1)}`);
    deepest = Math.max(deepest, thick);
  }
  assert.ok(deepest > 25 && deepest < 50, `${deepest.toFixed(1)} thick`);
});

test('clouds are heaps of round puffs, the same on every load, nearest first and clear of the rock', () => {
  const p = puffs(), away = i => Math.hypot(p[i], p[i + 1] - 23, p[i + 2] - 84);
  assert.ok(p.length > 4000 && p.every(Number.isFinite));
  assert.deepEqual(puffs(), p);
  for (let i = 0; i < p.length; i += 4) {
    assert.ok(p[i + 1] >= CLOUD_Y && p[i + 3] > 0, 'sits on the underside and has a size');
    if (i) assert.ok(away(i) >= away(i - 4) - 1e-3, 'nearest first');
  }
  // the island is towed over all of them, so every one must fit under the rock, even when the island dips
  const rock = makeIsland(new LineBasicMaterial())[0].geometry; rock.computeBoundingBox();
  let top = -Infinity; for (let i = 0; i < p.length; i += 4) top = Math.max(top, p[i + 1] + p[i + 3]);
  assert.ok(top < rock.boundingBox.min.y - 3, `cloud tops at ${top.toFixed(1)}, rock down to ${rock.boundingBox.min.y.toFixed(1)}`);
});
