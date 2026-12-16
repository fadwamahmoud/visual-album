// The island in two draw calls: a depth-only fill (the occluder) that hides what's behind it, and the rows of its grids as lines.
// The top and the underside share one vertex buffer, which both objects use.
import * as THREE from 'three';
import {R, rim, top, under} from './shape.js';

const ROWS = 100, COLS = 300, W = 2.4 * R; // rows, and points along each (fine enough for the field to bend), over a W-wide square; the same for the top and the underside
const ANG = 360; // points around the outline
const LIGHT = new THREE.Vector3(-.75, .55, .35).normalize(), DARK = 1, PALE = .42; // where the light comes from; how much ink a line has in full shadow and in full light

// a (cols+1)×(rows+1) grid starting at vertex `base`: its triangles, and each row as line segments, leaving out those that only run along the rim
function gridIndex(cols, rows, base, tris, lines, onRim = []) {
  for (let r = 0; r <= rows; r++) for (let c = 0; c < cols; c++) {
    const k = base + r * (cols + 1) + c;
    if (!(onRim[k] && onRim[k + 1])) lines.push(k, k + 1);
    if (r < rows) tris.push(k, k + cols + 1, k + 1, k + 1, k + cols + 1, k + cols + 2);
  }
}

// `line` draws the lines and needs vertexColors; they go from `ink` in shadow toward `paper` in the light
export function makeIsland(line, occluder, ink = '#000', paper = '#fff') {
  const GRID = (ROWS + 1) * (COLS + 1), pos = new Float32Array((2 * GRID + ANG + 1) * 3); // the top, the underside, the outline
  const onRim = new Uint8Array(2 * GRID);
  const put = (i, x, y, z) => { pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z; };
  // two square grids of parallel rows, one over the other; points past the rim are pulled onto it, where the two meet
  for (let r = 0, i = 0; r <= ROWS; r++) for (let c = 0; c <= COLS; c++, i++) {
    let x = (c / COLS - .5) * W, z = (r / ROWS - .5) * W, q = Math.hypot(x, z) / rim(Math.atan2(z, x));
    if (q > 1) { x /= q; z /= q; q = 1; onRim[i] = onRim[GRID + i] = 1; }
    put(i, x, top(x, z, q), z);
    put(GRID + i, x, q === 1 ? pos[i * 3 + 1] : (q && top(x / q, z / q, 1) * q * q) - under(x, z, q), z); // starts level with the land's edge
  }
  for (let c = 0; c <= ANG; c++) {
    const a = c / ANG * Math.PI * 2, x = Math.cos(a) * rim(a), z = Math.sin(a) * rim(a);
    put(2 * GRID + c, x, top(x, z, 1), z);
  }

  const tris = [], lines = [];
  gridIndex(COLS, ROWS, 0, tris, lines, onRim);
  gridIndex(COLS, ROWS, GRID, tris, lines, onRim);
  for (let c = 0; c < ANG; c++) lines.push(2 * GRID + c, 2 * GRID + c + 1);
  const position = new THREE.BufferAttribute(pos, 3); // one attribute object, so it uploads to the GPU once
  const fillGeo = new THREE.BufferGeometry().setAttribute('position', position).setIndex(tris);
  fillGeo.computeVertexNormals();
  const normal = fillGeo.attributes.normal, color = new Float32Array(pos.length), v = new THREE.Vector3(), c = new THREE.Color(), pale = new THREE.Color(paper), dark = new THREE.Color(ink);
  const below = LIGHT.clone().multiply(v.set(-1, 1, -1)); // the underside is lit as the mountains are, only from beneath. Its normals point up into the rock, so the light is turned around instead
  for (let i = 0; i < normal.count; i++) {
    const lit = i < 2 * GRID ? THREE.MathUtils.smoothstep(v.fromBufferAttribute(normal, i).dot(i < GRID ? LIGHT : below), -.1, .95) : 0;
    c.lerpColors(pale, dark, THREE.MathUtils.lerp(DARK, PALE, lit)).toArray(color, i * 3);
  }
  fillGeo.deleteAttribute('normal'); // only needed for the shading above
  const lineOf = Float32Array.from({length: position.count}, (_, i) => Math.floor(i / (COLS + 1))); // the top's rows come first
  const lineGeo = new THREE.BufferGeometry().setAttribute('position', position).setAttribute('line', new THREE.BufferAttribute(lineOf, 1)).setAttribute('color', new THREE.BufferAttribute(color, 3)).setIndex(lines);

  const fill = new THREE.Mesh(fillGeo, occluder);
  fill.renderOrder = -1; // depth goes down before any line is drawn
  return [fill, new THREE.LineSegments(lineGeo, line)];
}
