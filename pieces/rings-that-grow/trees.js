// Trees: tall, still, crystalline. Each rises out of a ring, then shatters from the top while its base sinks back in.
import * as THREE from 'three';
import {TAU, TREES, CAM_R, U, COMMON, clock, rr} from './land.js';

const LIFE = 20, TREE = .9; // average seconds per tree; tree scale
const V = THREE.Vector3, rv = () => new V(rr(-1, 1), rr(-1, 1), rr(-1, 1));

function design() { // a list of short pieces [a, b] in tree space, z up, root at 0
  const P = [], H = rr(.85, 1.45), piece = (a, b) => P.push([a, b]);
  const line = (a, b, step = .02, jit = .004) => { const n = Math.max(1, Math.round(a.distanceTo(b) / step)); let q = a.clone();
    for (let i = 1; i <= n; i++) { const r = a.clone().lerp(b, i / n); if (i < n) r.add(rv().multiplyScalar(jit)); piece(q, r); q = r; } };
  const burst = (c, n, l) => { for (let i = 0; i < n; i++) piece(c.clone(), c.clone().add(rv().normalize().multiplyScalar(l * rr(.5, 1.2)))); };
  const spike = (at, l) => { const d = rv(); d.z = Math.abs(d.z) + .9; piece(at.clone(), at.clone().add(d.normalize().multiplyScalar(l))); };
  // a thick column of strands, narrowing as it rises, bristling with shards
  const strands = 16 + (Math.random() * 8 | 0), W = rr(.07, .11), lean = new V(rr(-.03, .03), rr(-.03, .03), 0);
  for (let k = 0; k < strands; k++) { const ang = k / strands * TAU + rr(-.3, .3), rad = W * rr(.4, 1), o = new V(Math.cos(ang) * rad, Math.sin(ang) * rad, 0);
    line(o, o.clone().multiplyScalar(rr(.35, .6)).add(lean).add(new V(0, 0, H * rr(.82, 1))), .02, .005); }
  for (let i = 0; i < H * 230; i++) { const z = H * Math.pow(Math.random(), .8), q = 1 - .45 * z / H, ang = rr(0, TAU), c = new V(Math.cos(ang), Math.sin(ang), 0);
    const at = new V(lean.x * z / H + c.x * W * q * rr(.5, 1), lean.y * z / H + c.y * W * q * rr(.5, 1), z);
    const d = c.clone().multiplyScalar(rr(.3, 1)).add(new V(0, 0, rr(.5, 1.4))).add(rv().multiplyScalar(.25)).normalize();
    piece(at, at.clone().addScaledVector(d, rr(.02, .09) * (.5 + .7 * z / H))); }
  const top = new V(lean.x, lean.y, H); burst(top, 12, .07);
  for (let i = 0, n = Math.random() * 3 | 0; i < n; i++) { const z = H * rr(.6, .95); burst(new V(lean.x * z / H, lean.y * z / H, z), 8, .04); }
  const bough = (a, ang, tilt, L, k) => { // a bundle of k strands with shards along it and a burst at its end
    const d = new V(Math.cos(ang) * Math.sin(tilt), Math.sin(ang) * Math.sin(tilt), Math.cos(tilt)), e = a.clone().addScaledVector(d, L), side = new V(-Math.sin(ang), Math.cos(ang), 0);
    for (let j = 0; j < k; j++) { const o = side.clone().multiplyScalar(rr(-1, 1) * .01 * k).add(new V(0, 0, rr(-.01, .01))); line(a.clone().add(o), e.clone().addScaledVector(o, .3), .02, .003); }
    for (let i = 0; i < L * 60; i++) spike(a.clone().lerp(e, Math.random()), rr(.01, .04));
    burst(e, 8 + (Math.random() * 6 | 0), .05); return {e, d};
  };
  for (let b = 0, nb = 3 + (Math.random() * 4 | 0); b < nb; b++) {
    const z = H * rr(.35, .88), ang = rr(0, TAU), q = W * .5 * (1 - .45 * z / H);
    const a = new V(lean.x * z / H + Math.cos(ang) * q, lean.y * z / H + Math.sin(ang) * q, z), tilt = rr(.45, .95), L = rr(.25, .55) * (1.1 - .5 * z / H);
    const {e} = bough(a, ang, tilt, L, 4);
    if (Math.random() < .6) bough(a.clone().lerp(e, rr(.4, .8)), ang + rr(-.7, .7), Math.min(1.25, tilt + .3), L * rr(.3, .5), 2);
  }
  const shards = (cx, cy, n, spread, len) => { for (let i = 0; i < n; i++) { const ang = rr(0, TAU), rad = rr(0, spread), a = new V(cx + Math.cos(ang) * rad, cy + Math.sin(ang) * rad, 0);
    const d = new V(Math.cos(ang) * rr(.1, .6), Math.sin(ang) * rr(.1, .6), 1).add(rv().multiplyScalar(.2)).normalize(); piece(a, a.clone().addScaledVector(d, rr(.3, 1) * len)); } };
  shards(0, 0, 36, .2, .17); // a crystal tuft at the base
  for (let i = 0; i < 3; i++) { const ang = rr(0, TAU), rad = rr(.2, .45); shards(Math.cos(ang) * rad, Math.sin(ang) * rad, 6, .04, .07); }
  return {P, H: H * 1.06};
}

const SHADER = `
  uniform float uT,uNear,uFar,uU,uH,uLife;uniform vec2 uRoot;
  attribute vec3 aBase,aCen;attribute vec4 aFly;attribute float aBrk;
  varying float vFog,vBelow,vA;
  ${COMMON}
  vec3 rot(vec3 v,vec3 a,float t){return v*cos(t)+cross(a,v)*sin(t)+a*dot(a,v)*(1.-cos(t));}
  void main(){
    float u=uU;
    float g=uH*(1.-pow(1.-smoothstep(0.,.3,u),2.));          // the growth front climbs
    vec3 lp=aBase+(position-aBase)*clamp((g-aBase.z)/.04,0.,1.);
    float age=max(clamp((u-.56)/.44,0.,1.)*1.3-aBrk,0.)*uLife*.44; // seconds since this piece broke off
    float sink=smoothstep(.74,1.,u)*uH;
    vBelow=1.;vA=1.-smoothstep(.95,1.,u);
    if(age>0.){
      lp=aCen+rot(lp-aCen,normalize(aFly.xyz),aFly.w*age)+aFly.xyz*age*.12+vec3(0,0,.02*age*age);
      vA*=1.-smoothstep(.3,4.5,age);
    }else{lp.z-=sink;vBelow=lp.z;}
    vec4 mv=modelViewMatrix*vec4(place(uRoot)+lp,1.);
    vFog=smoothstep(uNear,uFar,-mv.z);
    gl_Position=projectionMatrix*mv;
  }`;
const FRAG = 'uniform vec3 uInk;varying float vFog,vBelow,vA;void main(){if(vBelow<0.)discard;gl_FragColor=vec4(uInk,mix(1.,.05,vFog)*vA);\n#include <colorspace_fragment>\n}';

export const trees = Array.from({length: TREES}, () => { const own = {uU: {value: 0}, uH: {value: 1}, uLife: {value: LIFE}, uRoot: {value: new THREE.Vector2()}};
  const m = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.ShaderMaterial({uniforms: {...U, ...own}, transparent: true, depthTest: false, vertexShader: SHADER, fragmentShader: FRAG}));
  m.frustumCulled = false; m.userData = own; return m; });
const born = [], roots = [];
const CAM_ARC = Array.from({length: 13}, (_, i) => { const az = .55 * (i / 6 - 1); return [CAM_R * Math.sin(az), -CAM_R * Math.cos(az)]; }); // every place the camera swings through

function spot(k) { // a random land point, not crowding the trees already standing, never on top of the camera
  const distant = Math.random() < .55; let best = [0, 2], far = -1; // over half grow out toward the horizon
  for (let i = 0; i < 40; i++) {
    const a = distant ? Math.PI / 2 + rr(-1.1, 1.1) : rr(0, TAU), q = distant ? rr(2.6, 5) : 2.4 * Math.sqrt(Math.random()), x = q * Math.cos(a), y = q * Math.sin(a);
    if (Math.min(...CAM_ARC.map(([cx, cy]) => Math.hypot(x - cx, y - cy))) < 1.4) continue; // close beside the lens is fine, around it is not
    const d = Math.min(9, ...roots.filter((_, j) => j !== k && roots[j]).map(([X, Y]) => Math.hypot(x - X, y - Y)));
    if (d > far) { far = d; best = [x, y]; } if (d > 1) break;
  }
  return roots[k] = best;
}

function plant(k, age) { // a new tree at a random spot, already `age` seconds into its life
  const {P, H} = design(), pos = [], base = [], cen = [], fly = [], brk = [];
  for (const [a, b] of P) { const c = a.clone().add(b).multiplyScalar(.5), d = rv().add(new V(0, 0, .7)).normalize().multiplyScalar(rr(.4, 1.3)), w = rr(-3, 3), k = Math.min(1, Math.max(0, 1 - c.z / H + rr(-.12, .12)));
    for (const q of [a, b]) { pos.push(q.x * TREE, q.y * TREE, q.z * TREE); base.push(a.x * TREE, a.y * TREE, a.z * TREE); cen.push(c.x * TREE, c.y * TREE, c.z * TREE); fly.push(d.x, d.y, d.z, w); brk.push(k); } }
  const g = trees[k].geometry; g.dispose(); // frees the old buffers on the GPU; the attributes below replace them
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aBase', new THREE.Float32BufferAttribute(base, 3));
  g.setAttribute('aCen', new THREE.Float32BufferAttribute(cen, 3)); g.setAttribute('aFly', new THREE.Float32BufferAttribute(fly, 4)); g.setAttribute('aBrk', new THREE.Float32BufferAttribute(brk, 1));
  const [x, y] = spot(k), o = trees[k].userData;
  o.uH.value = H * TREE; o.uRoot.value.set(x, y); o.uLife.value = rr(.8, 1.2) * LIFE;
  born[k] = clock.life - age * o.uLife.value / LIFE;
}
for (let k = 0; k < TREES; k++) plant(k, (k + .3) / TREES * LIFE); // staggered, so the first frame already has trees at every stage

export function updateTrees() { // age every tree, replant the finished ones, and push the land up under the growing ones
  for (let k = 0; k < TREES; k++) { const o = trees[k].userData; if (clock.life - born[k] >= o.uLife.value) plant(k, 0);
    const u = o.uU.value = Math.max(0, (clock.life - born[k]) / o.uLife.value);
    U.uTr.value[k].set(o.uRoot.value.x, o.uRoot.value.y, .12 * Math.min(1, u / .25) ** 2 * (1 - Math.max(0, (u - .74) / .26)) ** 2); }
}

export const standing = k => { const u = trees[k].userData.uU.value; return u > .3 && u < .55; }; // fully grown, not yet breaking
export const breakTree = k => { born[k] = clock.life - .56 * trees[k].userData.uLife.value; }; // jump to the moment it starts to shatter

export function shatter() { // a random standing tree breaks apart now (on a bass hit)
  const grown = trees.map((m, k) => k).filter(standing);
  if (grown.length) breakTree(grown[Math.random() * grown.length | 0]);
}
