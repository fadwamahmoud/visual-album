// The hands: two rigged hand models (models/, MIT, see models/LICENSE.md), posed once with relaxed, curved fingers and copied.
// Each copy reaches in toward the island on a slant from the left or the right, holds, and draws back out, its pointer finger pulling up the island's lines (field.js), on a path that is clear of
// the island and of the camera's view of it. All copies of one model are one instanced mesh, drawn twice, so every hand together is
// four draw calls. A fragment shader draws them as level contour lines over a ground-coloured fill, however a hand is turned; the second draw inks the outline.
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {mergeVertices} from 'three/addons/utils/BufferGeometryUtils.js';
import {SLOTS} from './field.js';
import {HAUL} from './tug.js';

const {smoothstep, smootherstep, lerp, degToRad, randFloat: rand} = THREE.MathUtils;
const S = 130, STEP = .2, EDGE = 0, PER_SIDE = SLOTS / 2; // model metres to world units; height between contour lines; thickness of the outline, 0 for none; copies of each hand
const INSIDE = .8; // the field's lines run this far into the finger, so their ends are hidden
const GAP = [2, 4], OFF = 20; // how far a hand stops short of the island; how far past the edge of the frame its fingertip starts and ends, so the whole hand is out of view
export const SLANT = [70, 60], SHALLOW = [15, 45], MOSTLY = .8; // how steeply hands come in, in degrees above level on screen: the usual range, the rest, and the share that is usual
// hands aim up to this far left or right of the middle, wherever the whole hand fits inside this share of the frame even at full haul; past the second it would be too cut off to come at all
const SHOULDER = 40, FIT = .95, CUT = 1.15;
const ROLL = [190, 200]; // how far a hand is turned from palm down toward showing its palm or its back to the camera (degrees), so its fingers fan out and it reads as a hand
const ARC = 6, TRAIL = .15; // a hand comes in along a curve this deep, its wrist trailing by this angle (radians), and both straighten out as it arrives
const DRIFT = 2, SWAY = .3; // how far a hand floats about, and how much it turns (radians), so it never stops dead
const REST = 5, JOIN = 9.5, STAGGER = 6; // once every hand has let go, the island falls this long before one comes back for it; a hand only joins another that will hold on at least this much longer, so they never leave it for just a moment; how long the others wait after the first (all seconds)
const YANK = 1.6; // how far a struck chord jerks the winning hand away from the island
const DEPTH = .12, APART = Math.cos(.9); // lean toward or away from the camera; least angle between hands, wide enough for only one a side
// how far each finger bends at its knuckle, middle and end joint (radians): a hand at rest closes a little more toward the
// little finger, so the pointer still leads
const CURL = {'index-finger': [.2, .36, .2], 'middle-finger': [.36, .5, .28], 'ring-finger': [.46, .58, .32], 'pinky-finger': [.52, .6, .34]};
const THUMB = [.12, .2, .3]; // the same for the thumb's three joints
const FLEX = {bend: [.34, .44, .26], thumb: [.12, .24, .26]}; // how much further each joint goes when a finger is fully pressed; opened out, it goes as far the other way
const STIFF = 14, LOOSE = .45, PRESS = .55, LIFT = .22, FLICK = 14, IDLE = .16; // how quickly a finger answers (radians a second) and how soon it stops springing; how far a ringing note holds it down, how far it lifts before it strikes, how hard a struck note drives it; how much it stirs with no track playing
export const MODELS = [
  {url: new URL('./models/left.glb', import.meta.url).href, mirror: true},
  {url: new URL('./models/right.glb', import.meta.url).href, mirror: false},
];

// bends the fingers, by default into a relaxed hand. The model's joints all hang off one parent, so each finger is first chained root to tip
export function curl(gltf, mirror, fingers = CURL, thumb = THUMB) {
  gltf.scene.updateMatrixWorld(true);
  const at = o => o.getWorldPosition(new THREE.Vector3()), palm = new THREE.Vector3(mirror ? 1 : -1, 0, 0);
  const bend = (names, angles, toward) => {
    const joints = names.map(n => gltf.scene.getObjectByName(n));
    for (let i = 1; i < joints.length; i++) joints[i - 1].attach(joints[i]); // attach keeps each joint where it is
    const axis = at(joints.at(-1)).sub(at(joints[0])).cross(toward).normalize(); // turning about this swings the finger toward `toward`
    const local = joints.map(j => axis.clone().applyQuaternion(j.getWorldQuaternion(new THREE.Quaternion()).invert()));
    angles.forEach((a, i) => joints[i].rotateOnAxis(local[i], a));
  };
  for (const [f, angles] of Object.entries(fingers)) bend(['phalanx-proximal', 'phalanx-intermediate', 'phalanx-distal', 'tip'].map(j => `${f}-${j}`), angles, palm);
  bend(['thumb-metacarpal', 'thumb-phalanx-proximal', 'thumb-phalanx-distal', 'thumb-tip'], thumb, palm.clone().add(new THREE.Vector3(0, 0, 1))); // across the palm, toward the fingers
}

// the model-to-world matrix that puts a hand's pointer fingertip at `tip`, palm facing about `palm`, and the line from wrist to
// pointer fingertip along `reach`: that line is the slant the eye reads, since curled fingers hang well below the forearm's
function placement(gltf, {mirror, tip, reach, palm}) {
  const V = THREE.Vector3, at = n => gltf.scene.getObjectByName(n).getWorldPosition(new V()), end = at('index-finger-tip');
  const basis = (x, y) => new THREE.Matrix4().makeBasis(x, y, new V().crossVectors(x, y));
  const y = at('wrist').sub(end).normalize(), x = new V(mirror ? 1 : -1, 0, 0).projectOnPlane(y).normalize(); // the palm faces -x on the right hand, +x on the (mirrored) left
  const Y = new V(...reach).normalize().negate(), X = new V(...palm).projectOnPlane(Y).normalize();
  const m = basis(X, Y).multiply(basis(x, y).transpose()).scale(new V(S, S, S));
  return m.setPosition(new V(...tip).sub(end.applyMatrix4(m)));
}

// the skinned surface baked into a plain geometry where `h` places it, so nothing is skinned at draw time.
// The hands bake with the pointer fingertip at the origin, the hand reaching along +z and the palm facing -y; each copy's matrix moves it from there.
// It is baked relaxed, with every finger pressed, and with every finger opened: `bent` and `arced` are the curve through the three, so that a
// point goes to position + bent * a + arced * a² when its `finger` (0 the thumb, 4 the little finger) is pressed by a, from -1 to about 1
export function handGeometry(gltf, h) {
  gltf.scene.updateMatrixWorld(true);
  let skinned; gltf.scene.traverse(o => { if (o.isSkinnedMesh) skinned = o; });
  const m = placement(gltf, h).multiply(skinned.matrixWorld), n = skinned.geometry.attributes.position.count;
  const v = new THREE.Vector3(), tip = gltf.scene.getObjectByName('index-finger-tip'), place = placement(gltf, h), tips = [];
  const bake = () => {
    gltf.scene.updateMatrixWorld(true); skinned.skeleton.update();
    const pos = new Float32Array(n * 3); for (let i = 0; i < n; i++) skinned.getVertexPosition(i, v).applyMatrix4(m).toArray(pos, i * 3);
    tips.push(tip.getWorldPosition(new THREE.Vector3()).applyMatrix4(place)); return pos;
  };
  const flex = by => curl(gltf, h.mirror, Object.fromEntries(Object.keys(CURL).map(f => [f, FLEX.bend.map(a => a * by)])), FLEX.thumb.map(a => a * by));
  const pos = bake(); flex(1); const shut = bake(); flex(-2); const open = bake();
  const bent = shut.map((p, i) => (p - open[i]) / 2), arced = shut.map((p, i) => (p + open[i]) / 2 - pos[i]), finger = new Float32Array(n), {skinIndex, skinWeight} = skinned.geometry.attributes;
  for (let i = 0; i < n; i++) { // the finger that moves this point most
    const pull = [0, 0, 0, 0, 0];
    for (let k = 0; k < 4; k++) { const f = FINGERS.findIndex(name => skinned.skeleton.bones[skinIndex.getComponent(i, k)].name.startsWith(name)); if (f >= 0) pull[f] += skinWeight.getComponent(i, k); }
    finger[i] = pull.indexOf(Math.max(...pull));
  }
  const of = (array, size) => new THREE.BufferAttribute(array, size);
  const g = mergeVertices(new THREE.BufferGeometry().setAttribute('position', of(pos, 3)).setAttribute('bent', of(bent, 3)).setAttribute('arced', of(arced, 3)).setAttribute('finger', of(finger, 1)).setIndex(skinned.geometry.index.clone())); // the model splits points along its texture seams, which would split the outline
  g.userData = {tipBent: tips[1].clone().sub(tips[2]).divideScalar(2), tipArced: tips[1].clone().add(tips[2]).divideScalar(2).sub(tips[0])}; // the same for the pointer fingertip
  g.userData.ahead = Math.max(...[pos, shut, open].map(p => p.reduce((most, z, i) => i % 3 === 2 && z > most ? z : most, -Infinity))); // how far the hand ever pokes past the fingertip
  g.computeVertexNormals();
  return g;
}
const FINGERS = ['thumb', 'index-finger', 'middle-finger', 'ring-finger', 'pinky-finger'];
const BAKE = {tip: [0, 0, 0], reach: [0, 0, 1], palm: [0, -1, 0]};

// how far in a hand is, t seconds into its visit: eases in over `rise`, holds for `hold`, eases out over `fall`; 0 outside
export function reach(t, {rise, hold, fall}) {
  if (t <= 0 || t >= rise + hold + fall) return 0;
  if (t < rise) return smootherstep(t, 0, rise);
  return t < rise + hold ? 1 : 1 - smootherstep(t, rise + hold, rise + hold + fall);
}

// how hard a hand that is `k` of the way in pulls on the island's lines: nothing until it is close, full once it is in
export const pull = k => smoothstep(k, .7, .98);

// the one of `points` closest to `p`
export function nearest(points, p) {
  let best = Infinity, at = 0;
  for (let i = 0; i < points.length; i += 3) {
    const d = (points[i] - p.x) ** 2 + (points[i + 1] - p.y) ** 2 + (points[i + 2] - p.z) ** 2;
    if (d < best) { best = d; at = i; }
  }
  return new THREE.Vector3().fromArray(points, at);
}

// how far the points reach from the middle along `dir`: past this distance, nothing along `dir` can touch them
export function extent(points, dir) {
  let far = -Infinity;
  for (let i = 0; i < points.length; i += 3) far = Math.max(far, points[i] * dir.x + points[i + 1] * dir.y + points[i + 2] * dir.z);
  return far;
}

// a random way in, slanting down from the left or the right within `steep`'s range of angles. It crosses the view instead of
// running along it, so the hand is neither behind the island nor in front of it, and keeps clear of the directions in `taken`;
// null when there's no room. `from` picks the side, -1 left or 1 right. `toCam` points from the middle to the camera
export function approach(toCam, taken, steep, from) {
  const right = new THREE.Vector3(0, 1, 0).cross(toCam).normalize(), up = toCam.clone().cross(right);
  for (let i = 0; i < 30; i++) {
    const a = degToRad(rand(...steep)), side = from ?? (Math.random() < .5 ? -1 : 1);
    const dir = right.clone().multiplyScalar(side * Math.cos(a)).addScaledVector(up, Math.sin(a)).addScaledVector(toCam, rand(-DEPTH, DEPTH)).normalize();
    if (taken.every(d => d.dot(dir) < APART)) return dir;
  }
  return null;
}

// how far from `from` a point moving along `dir` leaves the camera's frame
export function edge(from, dir, cam) {
  const p = new THREE.Vector3();
  for (let d = 0; ; d++) if (d > 200 || Math.max(Math.abs(p.copy(from).addScaledVector(dir, d).project(cam).x), Math.abs(p.y)) > 1) return d;
}

// how much of the frame a hand placed by `m` needs: at 1 its outermost point touches the edge, above that it is cut off
export function spill(points, m, cam) {
  const p = new THREE.Vector3(); let most = 0;
  for (let i = 0; i < points.length; i += 24) { // every eighth point is plenty
    p.fromArray(points, i).applyMatrix4(m).project(cam);
    most = Math.max(most, Math.abs(p.x), Math.abs(p.y));
  }
  return most;
}

// where `hand` would stop if it came in along `dir`: turned so it reads as a hand, short of the island, and at a random one of
// the spots where all of it is in the frame, or failing that the one where most is
function settle(hand, dir, cam, toCam, island) {
  const right = new THREE.Vector3(0, 1, 0).cross(toCam).normalize(), side = Math.sign(right.dot(dir));
  const roll = degToRad(rand(...ROLL)) * side * (hand.mirror ? 1 : -1); // whichever way puts the thumb on top
  const Z = dir.clone().negate(), over = new THREE.Vector3(0, 1, 0).projectOnPlane(dir).normalize();
  const Y = over.clone().multiplyScalar(Math.cos(roll)).addScaledVector(toCam, Math.sin(roll)).projectOnPlane(Z).normalize(); // out of the back of the hand
  const turn = new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(Y, Z), Y, Z), m = turn.clone();
  const clear = extent(island, dir) + hand.ahead + rand(...GAP), points = hand.mesh.geometry.attributes.position.array, spots = [];
  for (let x = 0; x <= SHOULDER; x += 2) {
    const aim = right.clone().multiplyScalar(side * x), near = clear - aim.dot(dir);
    spots.push({dir, side, over, turn, aim, near, spill: spill(points, m.setPosition(aim.clone().addScaledVector(dir, near + HAUL)), cam)});
  }
  const whole = spots.filter(s => s.spill < FIT);
  return whole.length ? whole[Math.floor(Math.random() * whole.length)] : spots.reduce((a, b) => b.spill < a.spill ? b : a);
}

// starts a visit, or puts it off a moment when every clear way in is taken. `part` is its part in the music, which says when and from which side
function visit(hand, hands, cam, toCam, island, part) {
  hand.steep ??= Math.random() < MOSTLY ? SLANT : SHALLOW; // kept while it waits, or every hand that finds the usual range full would come in shallow
  const others = hands.filter(o => o !== hand && o.dir), taken = others.map(o => o.dir);
  let best = null;
  for (let i = 0; i < 10 && !(best?.spill < FIT); i++) { // shallow hands only fit on wide screens, so after a few tries it takes the usual slant
    const steep = i < 3 ? hand.steep : SLANT, dir = approach(toCam, taken, steep, part?.side) ?? (part && approach(toCam, [], steep, part.side)), // the music can't wait for more room
       spot = dir && settle(hand, dir, cam, toCam, island);
    if (spot && (part || !others.some(o => o.side === spot.side)) && !(best?.spill < spot.spill)) best = spot; // the view swings, so a side can look free when it is not
  }
  if (!best || !part && !(best.spill < CUT)) { hand.t = -.3; return; }
  const e = best.turn.elements, start = best.aim.clone().addScaledVector(best.over, ARC); // the curve begins this far over
  hand.mesh.geometry.attributes.up.setXYZ(hand.i, e[1], e[5], e[9]).needsUpdate = true;
  Object.assign(hand, best, {start, phase: rand(0, 2 * Math.PI), steep: null, far: Math.max(best.near, edge(start, best.dir, cam)) + OFF, rise: rand(5, 7.5), hold: rand(8, 12), fall: rand(5, 7.5), t: 0, part: null}, part && {rise: part.rise, hold: part.hold, fall: part.fall, part});
}

// `island`: the island's group, fill first, which the hands stop short of and which may move; `field`: the pull on its lines, which they drive; `tug`: their hold on the island itself
export async function makeHands(fog, inkColor, island, field, tug) {
  const loader = new GLTFLoader(), points = island.children[0].geometry.attributes.position.array;
  const geos = await Promise.all(MODELS.map(async m => {
    const gltf = await loader.loadAsync(m.url);
    curl(gltf, m.mirror);
    return handGeometry(gltf, {...BAKE, mirror: m.mirror});
  }));
  for (const g of geos) {
    g.computeBoundingBox();
    g.setAttribute('press', new THREE.InstancedBufferAttribute(new Float32Array(PER_SIDE * 4), 4).setUsage(THREE.DynamicDrawUsage)); // how far each copy's fingers are pressed, from the thumb on
    g.setAttribute('little', new THREE.InstancedBufferAttribute(new Float32Array(PER_SIDE), 1).setUsage(THREE.DynamicDrawUsage)); // and its little finger, the fifth
    g.setAttribute('up', new THREE.InstancedBufferAttribute(new Float32Array(PER_SIDE * 3), 3)); // which way is up for each copy, in its own space; set once a visit
  }
  const material = new THREE.ShaderMaterial({
    uniforms: {uInk: {value: new THREE.Color(inkColor)}, uGround: {value: fog.color}, uNear: {value: fog.near}, uFar: {value: fog.far}, uStep: {value: STEP}, uWrist: {value: geos[0].boundingBox.min.z}},
    // the hand fades out toward the wrist, where the model is cut off. Its lines are levels of its own height, so they ride along with it; world height would make them crawl over it as it moves
    vertexShader: `attribute vec3 up,bent,arced;attribute float finger,little;attribute vec4 press;uniform float uNear,uFar,uWrist;varying float vY,vFog;
      void main(){float a=finger>3.5?little:press[int(finger+.5)];vec3 p=position+bent*a+arced*a*a;\n#ifdef OUTLINE\np+=normal*OUTLINE;\n#endif\nvec4 w=modelMatrix*instanceMatrix*vec4(p,1.);vY=dot(position,up);vec4 mv=viewMatrix*w;
        vFog=max(smoothstep(uNear,uFar,-mv.z),1.-smoothstep(uWrist,uWrist*.75,position.z));gl_Position=projectionMatrix*mv;}`,
    // a line where the height crosses (k + .5) * step, about a pixel wide whatever the slope; ground colour elsewhere
    fragmentShader: `uniform vec3 uInk,uGround;uniform float uStep;varying float vY,vFog;
      void main(){float s=vY/uStep,px=abs(fract(s)-.5)/max(fwidth(s),1e-5),ink=1.-smoothstep(.0,1.,px);\n#ifdef OUTLINE\nink=1.;\n#endif
        gl_FragColor=vec4(mix(uGround,uInk,ink*(1.-vFog)),1.);\n#include <colorspace_fragment>\n}`,
    side: THREE.DoubleSide,
  });
  // the outline is the same hand, a hair fatter, in solid ink and seen from the inside: only its rim shows past the hand in front of it
  const outline = material.clone(); outline.side = THREE.BackSide; outline.defines = {OUTLINE: EDGE.toFixed(3)}; // GLSL needs the decimal point
  const meshes = geos.map(g => new THREE.InstancedMesh(g, material, PER_SIDE)), rims = EDGE ? meshes.map(m => new THREE.InstancedMesh(m.geometry, outline, PER_SIDE)) : [];
  rims.forEach((rim, i) => { rim.instanceMatrix = meshes[i].instanceMatrix; rim.frustumCulled = false; });
  const hands = [];
  for (const mesh of meshes) {
    mesh.frustumCulled = false; // the copies roam far from where the bounds were measured
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); // rewritten every frame
  }
  for (let i = 0; i < PER_SIDE; i++) for (const mesh of meshes) // left and right take turns
    hands.push({mesh, i, mirror: mesh === meshes[0], ahead: mesh.geometry.userData.ahead, t: -1, press: new Float32Array(5), pace: new Float32Array(5)}); // ahead: how far the hand pokes past its pointer fingertip

  const m = new THREE.Matrix4(), tilt = new THREE.Matrix4(), lean = new THREE.Euler(), at = new THREE.Vector3(), tip = new THREE.Vector3(), dragged = new THREE.Vector3(), HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);
  // each finger answers its own notes. The keys are laid out as on a piano: the left hand takes the low half, the right the high half, and a hand on its own takes all of them
  function play(h, i, dt, sound) {
    const right = h.side > 0, playing = Math.max(...sound.keys, sound.played); // with a track on, a finger moves only for key notes: it rests while anything else sounds
    for (let f = 0; f < 5; f++) {
      const order = right ? f : 4 - f, own = right ? order + 5 : order, both = [order * 2, order * 2 + 1], alone = 1 - tug.strain;
      const hold = lerp(sound.keys[own], Math.max(...both.map(k => sound.keys[k])), alone), flick = lerp(sound.struck[own], Math.max(...both.map(k => sound.struck[k])), alone);
      const idle = IDLE * Math.sin(field.uTime.value * (.7 + .13 * f) + h.phase + f * .9), ready = -LIFT * playing * (1 - hold); // while keys play, the others hover over theirs
      const to = lerp(idle, PRESS * hold + ready, sound.level);
      h.pace[f] += ((to - h.press[f]) * STIFF ** 2) * dt + FLICK * flick;
      h.pace[f] *= Math.exp(-2 * LOOSE * STIFF * dt);
      h.press[f] = THREE.MathUtils.clamp(h.press[f] + h.pace[f] * dt, -1, 1.3);
    }
    const {press, little} = h.mesh.geometry.attributes;
    press.setXYZW(h.i, ...h.press).needsUpdate = true; little.setX(h.i, h.press[4]).needsUpdate = true;
  }
  // hands that are in when the track starts let go at once and make room
  function release() {
    for (const h of hands) if (h.dir && h.t < h.rise + h.hold) {
      const k = reach(h.t, h); let x = 0; while (x < 1 && 1 - smootherstep(x, 0, 1) > k) x += .01;
      h.fall = 3; h.t = h.rise + h.hold + x * h.fall;
    }
  }
  let started = false, aspect = 0, following = false;
  function update(dt, cam, sound) {
    if (sound.on && !following) release();
    following = sound.on;
    cam.updateMatrixWorld(); // the renderer only does this later, and `edge` needs where the camera is now
    const toCam = cam.position.clone().normalize();
    field.uTime.value += dt;
    if (cam.aspect !== aspect) { // the frame changed shape: hands it would now cut off start again somewhere they fit
      aspect = cam.aspect; started = false;
      for (const h of hands) if (h.dir && spill(h.mesh.geometry.attributes.position.array, m.copy(h.turn).setPosition(at.copy(h.aim).addScaledVector(h.dir, h.near)), cam) > 1) h.dir = h.part = null;
    }
    const begin = (h, part) => {
      visit(h, hands, cam, toCam, points, part); if (!h.dir) return;
      const i = hands.indexOf(h), grip = tug.grips[i]; grip.dir.copy(h.dir); grip.side = h.side;
      grip.foot.copy(nearest(points, at.copy(h.aim).addScaledVector(h.dir, h.near)));
      field.uFoot.value[i].copy(grip.foot);
    };
    if (following) for (const part of sound.visits) if (part.start <= sound.at && sound.at < part.to && !hands.some(h => h.part === part)) { // each visit of the track's that is due takes a free hand
      const h = hands.find(h => !h.dir); if (h) begin(h, part);
    }
    const joinable = () => hands.some(o => o.dir && o.rise + o.hold - o.t > JOIN), first = !started && !tug.loose;
    let held = false;
    hands.forEach((h, i) => {
      h.t = h.part && following ? sound.at - h.part.start : h.t + dt;
      if (h.dir && (h.t < 0 || h.t >= h.rise + h.hold + h.fall)) { h.dir = h.part = null; h.t = -rand(0, 1); }
      if (!following && !h.dir && (first || h.t >= 0 && (tug.loose > REST || joinable()))) {
        const alone = !first && !hands.some(o => o.dir);
        begin(h);
        if (h.dir && alone) for (const o of hands) if (!o.dir) o.t = -rand(0, STAGGER);
        if (h.dir && first) h.t = (.25 + i * .4) % 1 * (h.rise + h.hold + h.fall); // the first hands start well apart in their visits, so they don't all leave at once
      }
      const k = h.dir ? reach(h.t, h) : 0, leave = h.rise + h.hold, grip = tug.grips[i]; grip.pull = pull(k);
      held ||= h.dir && h.t < h.rise ? k > .3 : grip.pull > 0; // a hand steadies the island as it reaches for it, before it has hold of it
      if (h.dir && h.t >= leave && h.t - dt < leave) h.far = Math.max(h.near, edge(h.start, h.dir, cam)) + OFF; // the view has swung since it came in, so find its way out afresh as it starts to leave
      if (k) {
        play(h, i, dt, sound);
        const wave = (speed, shift) => Math.sin(h.t * speed + h.phase * shift); // slow waves that never line up, so the float doesn't repeat
        at.copy(h.aim).addScaledVector(h.dir, lerp(h.far, h.near, k) + DRIFT * wave(.55, 2)).addScaledVector(h.over, ARC * (1 - k) ** 2 + DRIFT * wave(.8, 1)); // the pointer fingertip
        // it moves as one with the spot it holds, and strains ahead of it when it has the strength
        dragged.copy(grip.foot).applyMatrix4(island.matrixWorld).sub(grip.foot);
        const ahead = grip.haul - dragged.dot(h.dir);
        at.addScaledVector(dragged.addScaledVector(h.dir, (ahead + Math.hypot(ahead, 1)) / 2), grip.pull * (1 - tug.sky.y));
        if (grip.side === tug.lead) at.addScaledVector(h.dir, YANK * tug.jolt * grip.pull);
        tilt.makeRotationFromEuler(lean.set(SWAY * wave(.6, 3) - TRAIL * (1 - k), SWAY * wave(.45, 4), 2 * SWAY * wave(.5, 5))); // about the fingertip
        h.mesh.setMatrixAt(h.i, m.multiplyMatrices(h.turn, tilt).setPosition(at));
        const {tipBent, tipArced} = h.mesh.geometry.userData, a = h.press[1];
        at.add(tip.copy(tipBent).multiplyScalar(a).addScaledVector(tipArced, a * a).applyMatrix4(m.setPosition(0, 0, 0))); // the static follows the pointer as it bends
        island.worldToLocal(at.addScaledVector(h.dir, INSIDE)); // the lines are bent in the island's own space
      } else h.mesh.setMatrixAt(h.i, HIDDEN);
      field.uTip.value[i].copy(at).setW(grip.pull * (1 - tug.strain * .25 * (1 - grip.side * tug.edge))); // the loser's static thins out
      if (grip.pull) field.uRope.value[grip.side < 0 ? 0 : 1].copy(at); // there is only ever one hand a side
    });
    tug.loose = held ? 0 : tug.loose + dt;
    field.uDuel.value.set(tug.strain, tug.edge);
    started = true;
    for (const mesh of meshes) mesh.instanceMatrix.needsUpdate = true;
  }
  return {object: new THREE.Group().add(...meshes, ...rims), update};
}
