// The hands reaching out of the sky: two rigged hand models (models/, MIT, see models/LICENSE.md) frozen in their rest pose,
// scaled far past the island, and drawn as horizontal contour slices over the same depth-only fill as the island.
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

const S = 700, STEP = 1; // model metres to world units (the palm comes out about as wide as the island); height between slices
// tip: where the middle fingertip lands; reach: the way the fingers point; palm: roughly the way the palm faces
export const HANDS = [
  {url: new URL('./models/left.glb', import.meta.url).href, mirror: true, tip: [-26, 16, -10], reach: [.55, -.55, .45], palm: [.3, -1, 0]},
  {url: new URL('./models/right.glb', import.meta.url).href, mirror: false, tip: [26, 16, -10], reach: [-.55, -.55, .45], palm: [-.3, -1, 0]},
];

// the model-to-world matrix that puts a hand where `h` says
function placement(gltf, h) {
  const d = new THREE.Vector3(...h.reach).normalize(), p = new THREE.Vector3(...h.palm).projectOnPlane(d).normalize();
  // in the model the fingers run down -y, and the palm faces -x on the right hand, +x on the (mirrored) left
  const X = p.clone().multiplyScalar(h.mirror ? 1 : -1), Y = d.clone().negate(), Z = new THREE.Vector3().crossVectors(X, Y);
  const m = new THREE.Matrix4().makeBasis(X, Y, Z).scale(new THREE.Vector3(S, S, S));
  const at = gltf.scene.getObjectByName('middle-finger-tip').getWorldPosition(new THREE.Vector3()).applyMatrix4(m);
  return m.setPosition(new THREE.Vector3(...h.tip).sub(at));
}

// the hand's skinned surface baked into a plain world-space geometry, so nothing is skinned at draw time
export function handGeometry(gltf, h) {
  gltf.scene.updateMatrixWorld(true);
  let skinned; gltf.scene.traverse(o => { if (o.isSkinnedMesh) skinned = o; });
  const m = placement(gltf, h).multiply(skinned.matrixWorld), n = skinned.geometry.attributes.position.count;
  const pos = new Float32Array(n * 3), v = new THREE.Vector3();
  for (let i = 0; i < n; i++) skinned.getVertexPosition(i, v).applyMatrix4(m).toArray(pos, i * 3);
  return new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(pos, 3)).setIndex(skinned.geometry.index.clone());
}

// where the triangles cross each horizontal plane y = (k + .5) * step, as line segments; the half step keeps planes off the grid of vertices
export function slice(pos, index, step) {
  const out = [], y = i => pos[i * 3 + 1];
  const cross = (a, b, L) => { const t = (L - y(a)) / (y(b) - y(a)); for (let k = 0; k < 3; k++) out.push(pos[a * 3 + k] + t * (pos[b * 3 + k] - pos[a * 3 + k])); };
  for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = [index[t], index[t + 1], index[t + 2]];
    const lo = Math.ceil(Math.min(y(a), y(b), y(c)) / step - .5), hi = Math.floor(Math.max(y(a), y(b), y(c)) / step - .5);
    for (let k = lo; k <= hi; k++) {
      const L = (k + .5) * step;
      for (const [p, q] of [[a, b], [b, c], [c, a]]) if ((y(p) < L) !== (y(q) < L)) cross(p, q, L); // a plane through a triangle crosses exactly two of its edges
    }
  }
  return new Float32Array(out);
}

export async function makeHands(ink, occluder) {
  const loader = new GLTFLoader();
  const body = mergeGeometries(await Promise.all(HANDS.map(async h => handGeometry(await loader.loadAsync(h.url), h))));
  const fill = new THREE.Mesh(body, occluder);
  fill.renderOrder = -1; // depth goes down before any line is drawn
  const lines = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(slice(body.attributes.position.array, body.index.array, STEP), 3));
  return [fill, new THREE.LineSegments(lines, ink)];
}
