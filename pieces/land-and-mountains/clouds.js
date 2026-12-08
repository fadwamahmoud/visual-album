// Cloud far below the island: rows of flat lines kept only where the cloud is thick. Lines only, so the sky shows through.
import * as THREE from 'three';
import {thick, CLOUD_Y} from './shape.js';

const SIZE = 420, COLS = 260, ROWS = 220;

export function makeClouds(ink) {
  const pts = [], x = c => (c / COLS - .5) * SIZE;
  for (let r = 0; r <= ROWS; r++) {
    const z = (r / ROWS - .5) * SIZE;
    // each unbroken run of thick cells is one straight segment, not one segment per cell
    for (let c = 0, start = -1; c <= COLS; c++) {
      const on = c < COLS && thick(x(c), z);
      if (on && start < 0) start = c;
      else if (!on && start >= 0) { pts.push(x(start), CLOUD_Y, z, x(c), CLOUD_Y, z); start = -1; }
    }
  }
  return new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)), ink);
}
