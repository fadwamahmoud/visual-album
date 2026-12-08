// The island in two draw calls: a depth-only fill (the occluder) that hides what's behind it, and the rows of its grids as lines.
// The top and the underside share one vertex buffer, which both objects use.
import * as THREE from 'three';
import {R, rim, top, hang} from './shape.js';

const N = 60, W = 2.4 * R; // top: N×N cells over a W-wide square
const ANG = 300, RINGS = 36; // underside: points around × rings from rim to tip

// a (cols+1)×(rows+1) grid starting at vertex `base`: its triangles, and each row as line segments
function gridIndex(cols, rows, base, tris, lines) {
  for (let r = 0; r <= rows; r++) for (let c = 0; c < cols; c++) {
    const k = base + r * (cols + 1) + c;
    lines.push(k, k + 1);
    if (r < rows) tris.push(k, k + cols + 1, k + 1, k + 1, k + cols + 1, k + cols + 2);
  }
}

export function makeIsland(ink, occluder) {
  const TOP = (N + 1) ** 2, pos = new Float32Array((TOP + (ANG + 1) * (RINGS + 1)) * 3);
  let p = 0;
  // top: a square grid of parallel rows; points past the rim are pulled onto it, so the rows end in the island's outline
  for (let r = 0; r <= N; r++) for (let c = 0; c <= N; c++) {
    let x = (c / N - .5) * W, z = (r / N - .5) * W, q = Math.hypot(x, z) / rim(Math.atan2(z, x));
    if (q > 1) { x /= q; z /= q; q = 1; }
    pos[p++] = x; pos[p++] = top(x, z, q); pos[p++] = z;
  }
  // underside: rings from the rim (q 1) down to the tip (q 0), spaced evenly in depth, so the rock reads in horizontal strata
  for (let r = 0; r <= RINGS; r++) for (let c = 0; c <= ANG; c++) {
    const a = c / ANG * Math.PI * 2, q = 1 - (r / RINGS) ** 1.25, x = Math.cos(a) * rim(a) * q, z = Math.sin(a) * rim(a) * q;
    pos[p++] = x; pos[p++] = top(x, z, q) - hang(x, z, a, q); pos[p++] = z;
  }

  const tris = [], lines = [];
  gridIndex(N, N, 0, tris, lines);
  gridIndex(ANG, RINGS, TOP, tris, lines);
  const position = new THREE.BufferAttribute(pos, 3); // one attribute object, so it uploads to the GPU once
  const fillGeo = new THREE.BufferGeometry().setAttribute('position', position).setIndex(tris);
  const lineGeo = new THREE.BufferGeometry().setAttribute('position', position).setIndex(lines);

  const fill = new THREE.Mesh(fillGeo, occluder);
  fill.renderOrder = -1; // depth goes down before any line is drawn
  return [fill, new THREE.LineSegments(lineGeo, ink)];
}
