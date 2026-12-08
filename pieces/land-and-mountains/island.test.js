import test from 'node:test';
import assert from 'node:assert/strict';
import {LineBasicMaterial} from 'three';
import {makeIsland} from './island.js';
import {makeClouds} from './clouds.js';
import {hang, CLOUD_Y} from './shape.js';

test('island geometry is finite and every index points at a real vertex', () => {
  const [fill, lines] = makeIsland(new LineBasicMaterial());
  const pos = fill.geometry.attributes.position;
  assert.equal(lines.geometry.attributes.position, pos); // shared, so it uploads once
  assert.ok(pos.array.every(Number.isFinite));
  for (const g of [fill.geometry, lines.geometry]) assert.ok(g.index.array.every(i => i < pos.count));
});

test('the rock meets the land at the rim and hangs below it everywhere inside', () => {
  for (let a = 0; a < 6.28; a += .05) {
    assert.equal(hang(0, 0, a, 1), 0);
    for (const q of [0, .3, .6, .9]) assert.ok(hang(Math.cos(a) * 20 * q, Math.sin(a) * 20 * q, a, q) > 0);
  }
});

test('clouds are flat runs at the cloud height', () => {
  const p = makeClouds(new LineBasicMaterial()).geometry.attributes.position;
  assert.ok(p.count > 0 && p.count % 2 === 0);
  for (let i = 0; i < p.count; i += 2) {
    assert.equal(p.getY(i), CLOUD_Y);
    assert.equal(p.getZ(i), p.getZ(i + 1));
    assert.ok(p.getX(i) < p.getX(i + 1));
  }
});
