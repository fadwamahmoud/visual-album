// Walkers: lone solid figures crossing the land from edge to edge, feeling every slope and going around the trees.
import * as THREE from 'three';
import {TAU, CAM_R, U, COMMON, FOG_FRAG, clock, rr, warp, ground} from './land.js';
import {trees} from './trees.js';

const WALKERS = 7, FIG = .3, EDGE = 5.6; // figure height; walkers enter and leave beyond this radius, out of frame or lost in the haze
const TUBES = 12, BALLS = 11; // body parts per figure
const V = THREE.Vector3, UP = new V(0, 0, 1);

const walkMat = new THREE.ShaderMaterial({uniforms: U, transparent: true, depthTest: false, fragmentShader: FOG_FRAG, vertexShader: `
  uniform float uT,uNear,uFar;attribute vec2 aRoot;varying float vFog;
  ${COMMON}
  void main(){vec4 mv=modelViewMatrix*vec4(place(aRoot)+(instanceMatrix*vec4(position,1.)).xyz,1.);vFog=smoothstep(uNear,uFar,-mv.z);gl_Position=projectionMatrix*mv;}`});
const body = (geo, n) => { geo.setAttribute('aRoot', new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2).setUsage(THREE.DynamicDrawUsage));
  const m = new THREE.InstancedMesh(geo, walkMat, n); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; return m; };
export const tubes = body(new THREE.CylinderGeometry(.8, 1, 1, 9, 1, true).translate(0, .5, 0), WALKERS * TUBES); // narrows toward its far end
export const balls = body(new THREE.SphereGeometry(1, 9, 7), WALKERS * BALLS);

const edgePoint = a => new V(Math.cos(a) * (EDGE + 1), Math.sin(a) * (EDGE + 1), 0); // goals lie past the edge, so walkers always leave
function enter(w, inside) { // step in from a random edge (or start somewhere inside, for the first frame), heading for the far side
  const a = inside ? Math.PI / 2 + rr(-1.4, 1.4) : rr(0, TAU), q = inside ? rr(.3, 4.5) : EDGE; // first walkers start out in view, ahead of the camera
  Object.assign(w, {x: Math.cos(a) * q, y: Math.sin(a) * q, base: FIG * rr(.55, .75), ph: rr(0, TAU), g: 0, go: 1, rest: 0, wn: 0, met: new Map(), wait: inside ? 0 : rr(0, 5), d: 0, len: Infinity, roam: 1});
  w.goal = edgePoint(a + Math.PI + rr(-.8, .8));
  const r = inside ? 1 : Math.random(); // first walkers just roam
  const az = .55 * Math.sin(clock.t), C = new V(CAM_R * Math.sin(az), -CAM_R * Math.cos(az), 0); // where the camera stands
  const fwd = C.clone().normalize().negate(), side = new V(-fwd.y, fwd.x, 0), s = Math.random() < .5 ? 1 : -1;
  if (r < .15) { // out of the haze, straight toward the viewer, passing just beside the lens
    const from = C.clone().addScaledVector(fwd, 7.5).addScaledVector(side, rr(-1.5, 1.5)), by = C.clone().addScaledVector(side, s * rr(.15, .45));
    w.x = from.x; w.y = from.y; w.goal = by.clone().addScaledVector(by.clone().sub(from).normalize(), 4); w.len = from.distanceTo(by) + 1.2; w.roam = .3; w.wait = rr(0, 3);
  } else if (r < .3) { // close across the front of the lens, side to side
    const mid = C.clone().addScaledVector(fwd, rr(.7, 1.6));
    w.x = mid.x - side.x * s * 3.5; w.y = mid.y - side.y * s * 3.5; w.goal = mid.clone().addScaledVector(side, s * 10); w.len = 7; w.roam = .3; w.wait = rr(0, 3);
  } else if (r < .6) { // a long crossing out on the far side, small against the horizon
    const away = Math.atan2(fwd.y, fwd.x), b = away + s * rr(.9, 1.4);
    w.x = Math.cos(b) * EDGE; w.y = Math.sin(b) * EDGE; w.goal = edgePoint(away - s * rr(.9, 1.4)); w.roam = .6;
  }
  w.h = Math.atan2(w.goal.y - w.y, w.goal.x - w.x); w.dir = new V(Math.cos(w.h), Math.sin(w.h), 0);
  return w;
}
const walkers = Array.from({length: WALKERS}, () => enter({}, true));

const m = new THREE.Matrix4(), X = new V(), Y = new V(), Z = new V();
function pose(w, i) { // walk cycle in the figure's own frame, root on the land under the hips
  const [ax, ay] = warp(w.x - w.dir.x * .03, w.y - w.dir.y * .03), [bx, by] = warp(w.x + w.dir.x * .03, w.y + w.dir.y * .03);
  const f = new V(bx - ax, by - ay, 0).normalize(), l = new V(-f.y, f.x, 0), H = FIG, ph = w.ph, g = w.g, md = w.dir;
  const x = w.x, y = w.y, g0 = ground(x, y);
  const up = Math.max(0, g), down = Math.max(0, -g), lean = Math.max(-.22, Math.min(.38, .55 * g)); // into the hill going up, back going down
  const at = (base, fw, lat, u) => base.clone().addScaledVector(f, fw).addScaledVector(l, lat).addScaledVector(UP, u);
  const dirOf = ang => UP.clone().multiplyScalar(-Math.cos(ang)).addScaledVector(f, Math.sin(ang));
  const tilt = p => p.clone().sub(hip).applyAxisAngle(l, lean).add(hip);
  const rt = tubes.geometry.attributes.aRoot, rb = balls.geometry.attributes.aRoot;
  let nt = i * TUBES, nb = i * BALLS;
  const tube = (A, B, rx, rz = rx) => { // a solid limb from A to B
    Y.subVectors(B, A); const len = Y.length() || 1e-4; Y.divideScalar(len);
    X.copy(l).addScaledVector(Y, -l.dot(Y)).normalize(); Z.crossVectors(X, Y);
    tubes.setMatrixAt(nt, m.makeBasis(X.multiplyScalar(rx), Y.multiplyScalar(len), Z.multiplyScalar(rz)).setPosition(A)); rt.setXY(nt++, x, y); };
  const ball = (C, r, tall = 1) => { balls.setMatrixAt(nb, m.makeScale(r, r, r * tall).setPosition(C)); rb.setXY(nb++, x, y); };
  const go = w.go, hip = new V(0, 0, H * (.5 - .03 * up + .012 * go * Math.cos(2 * ph))), sc = at(hip, .015 * H, 0, .3 * H);
  const swing = .42 * go * (1 - .3 * up + .2 * down);
  for (const s of [1, -1]) {
    const p = ph + (s > 0 ? 0 : Math.PI), th = swing * Math.sin(p), kb = .08 + go * (.25 * up + (.7 + .5 * up) * Math.max(0, Math.cos(p)) ** 1.5);
    const hs = at(hip, 0, s * .045 * H, 0), knee = hs.clone().addScaledVector(dirOf(th), .25 * H), ankle = knee.clone().addScaledVector(dirOf(th - kb), .25 * H);
    const lift = ground(x + md.x * ankle.dot(f) - md.y * ankle.dot(l), y + md.y * ankle.dot(f) + md.x * ankle.dot(l)) - g0; // this foot meets its own patch of land
    knee.z += lift * .5; ankle.z += lift;
    tube(hs, knee, .05 * H); ball(knee, .04 * H); tube(knee, ankle, .04 * H); ball(ankle, .03 * H); tube(ankle, at(ankle, .08 * H, 0, .08 * H * g), .03 * H, .022 * H);
    const q = ph + (s > 0 ? Math.PI : 0), al = .35 * go * (1 + .3 * up) * Math.sin(q), sh = at(sc, 0, s * .1 * H, -.03 * H), el = sh.clone().addScaledVector(dirOf(al), .16 * H), hand = el.clone().addScaledVector(dirOf(al + .3), .15 * H);
    ball(tilt(sh), .038 * H); tube(tilt(sh), tilt(el), .034 * H); ball(tilt(el), .028 * H); tube(tilt(el), tilt(hand), .028 * H); ball(tilt(hand), .024 * H);
  }
  tube(tilt(at(hip, 0, 0, -.07 * H)), tilt(sc), .11 * H, .07 * H); // coat, flaring a little at the hem
  const neck = tilt(at(sc, 0, 0, .05 * H));
  tube(tilt(at(sc, 0, 0, -.01 * H)), neck, .025 * H); ball(tilt(at(sc, 0, 0, .11 * H)), .055 * H, 1.2);
}

export function walk(dt, hush) { // move every walker on by dt seconds; in a hush they stand still
  walkers.forEach((w, i) => {
    if (w.wait > 0) { w.wait -= dt; pose(w, i); return; } // still out of frame, about to step in
    // where to: the far side, with a little wandering
    let ax = w.goal.x - w.x, ay = w.goal.y - w.y; const gl = Math.hypot(ax, ay) || 1;
    w.wn = Math.max(-.6, Math.min(.6, w.wn + rr(-1, 1) * dt * .6));
    const wn = w.wn * w.roam; // walkers with somewhere particular to be wander less
    [ax, ay] = [(ax * Math.cos(wn) - ay * Math.sin(wn)) / gl, (ax * Math.sin(wn) + ay * Math.cos(wn)) / gl];
    trees.forEach(tr => { // standing trees are obstacles; each one met gets its own random answer
      const o = tr.userData, vx = o.uRoot.value.x - w.x, vy = o.uRoot.value.y - w.y, d = Math.hypot(vx, vy) || 1e-3, nx = vx / d, ny = vy / d;
      if (o.uU.value < .03 || o.uU.value > .85 || d > 1.2) { w.met.delete(tr); return; }
      const ahead = nx * w.dir.x + ny * w.dir.y;
      if (!w.met.has(tr)) {
        if (ahead < .3 || d > 1) return;
        const side = Math.random() < .5 ? 1 : -1, r = Math.random(), away = Math.atan2(-ny, -nx);
        w.met.set(tr, side);
        if (w.roam < 1) {} // walkers with somewhere particular to be just go around
        else if (r > .55 && r < .8) w.goal = edgePoint(away + side * rr(.4, 1.3)); // change direction
        else if (r >= .8) { w.rest = rr(1.5, 3.5); w.goal = edgePoint(away + rr(-.6, .6)); } // stop, then turn back
      }
      const side = w.met.get(tr), near = Math.max(0, 1 - d / .85) * Math.max(0, ahead + .3), close = Math.max(0, (.55 - d) / .55);
      ax += (-ny * side * near * 2.4) - nx * close * 3; ay += (nx * side * near * 2.4) - ny * close * 3; // sidestep around it, never too close
      if (d < .34) { w.x -= nx * (.34 - d); w.y -= ny * (.34 - d); }
    });
    // turn gradually; slow down to rest, then set off again
    const dh = Math.atan2(Math.sin(Math.atan2(ay, ax) - w.h), Math.cos(Math.atan2(ay, ax) - w.h));
    w.h += Math.max(-1.6 * dt, Math.min(1.6 * dt, dh)); w.dir.set(Math.cos(w.h), Math.sin(w.h), 0);
    if (w.rest > 0) w.rest -= dt;
    w.go += ((w.rest > 0 || hush ? 0 : 1) - w.go) * Math.min(1, dt * 2.5);
    const [px, py] = warp(w.x - w.dir.x * .06, w.y - w.dir.y * .06), [qx, qy] = warp(w.x + w.dir.x * .06, w.y + w.dir.y * .06);
    const g = (ground(w.x + w.dir.x * .06, w.y + w.dir.y * .06) - ground(w.x - w.dir.x * .06, w.y - w.dir.y * .06)) / (Math.hypot(qx - px, qy - py) || .12); // rise over run ahead
    w.g += (g - w.g) * Math.min(1, dt * 4);
    const ds = w.base * w.go * (1 - .4 * Math.min(1, Math.abs(dh))) * Math.max(.4, Math.min(1.6, 1 - 1.3 * w.g)) * dt; // slower climbing and turning, quicker descending
    w.x += w.dir.x * ds; w.y += w.dir.y * ds; w.d += ds;
    w.ph += ds / (.8 * FIG * (1 - .25 * Math.max(0, w.g) + .15 * Math.max(0, -w.g))) * TAU;
    if (w.d > w.len || Math.hypot(w.x, w.y) > EDGE + .2 && w.x * w.dir.x + w.y * w.dir.y > 0) enter(w, false); // gone past the lens, or off the land
    pose(w, i);
  });
  for (const b of [tubes, balls]) { b.instanceMatrix.needsUpdate = true; b.geometry.attributes.aRoot.needsUpdate = true; }
}
