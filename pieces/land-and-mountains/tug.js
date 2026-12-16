// The island's weight: it hangs on a soft spring, so a hand that pulls on it drags it along and tips up the corner it has hold of, and
// it swings back when let go. All the while it is towed through the sky, which shows in the clouds sliding by below (clouds.js). Two hands fight
// over it, but only one wins at a time: the winner tows it its own way and drags the loser along, until the loser turns the tables.
// With no hand on it, it drops out of the sky, tumbling, until the next hand reaches for it: that steadies it, and it is upright again by the time it is caught.
import * as THREE from 'three';
import {SLOTS} from './field.js';

export const HAUL = 3; // how far one hand drags the island
const LIFT = .5, TWIST = .0045; // how much of its upward pull the island's weight lets through; how far it tips it
const SPRING = 2.6, DAMP = .4; // how quickly the island answers (radians a second), and how soon it stops swinging: below 1 it swings past and settles
const HEAVE = .3; // how much a lone hand's pull comes and goes, so it keeps tugging
const TOW = 11, WEIGH = 1.4; // how fast a winning hand tows the island through the sky (units a second), and how long it takes to get going or to glide to a stop (seconds)
const LEAD = [4, 7], WAVER = .38; // how long one hand stays on top in a fight (seconds), and how much its lead comes and goes meanwhile: below .5, so it never loses it
const KICK = 8, WRENCH = .014, TOPPLE = 1.5, RATTLE = .35, SHIVER = .4; // a struck chord: how hard the winning hand yanks the island along, and twists it; how hard it knocks a falling one; how much it rattles either
const SHUDDER = .09; // how far the island shakes while two hands are evenly matched
const PLUMMET = 85, DROP = 1.5, CATCH = 2; // how fast it falls (units a second); how quickly it gets into the fall, and out of it when caught (a second)
const WHIRL = 1.6, RIGHT = 2.3; // how fast it tumbles; how firmly a catch turns it upright again (both radians a second)
const BELOW = -50; // how far down the next clouds wait while it falls

// `grips`: each hand's hold, written by hands.js: the way it pulls, the point it pulls on (in the island's space), its side (-1 left, 1 right), and its pull from 0 to 1
export const makeTug = () => ({
  grips: Array.from({length: SLOTS}, () => ({dir: new THREE.Vector3(), foot: new THREE.Vector3(), side: 1, pull: 0, power: 0, haul: 0})),
  shift: new THREE.Vector3(), turn: new THREE.Vector3(), // where the island has been dragged to, and how it is tipped (radians about x, y and z)
  speed: new THREE.Vector3(), spin: new THREE.Vector3(), shake: new THREE.Vector3(),
  travel: new THREE.Vector2(), drift: new THREE.Vector2(), // how far it has been towed over the clouds (x and z), and how fast it is going
  loose: 0, sky: new THREE.Vector3(), // how long no hand has had hold of it, written by hands.js; how far it has fallen, how freely it is falling from 0 to 1, and how far the clouds have risen
  plunge: 0, roll: new THREE.Quaternion(), whirl: new THREE.Vector3(), // how fast it is falling; which way up it has tumbled, and how fast it is turning
  blow: 0, jolt: 0, // how much of the last chord is left, and how much of that has reached the island and the hands
  t: 0, strain: 0, // how hard two hands are fighting, from 0 to 1
  lead: 1, until: 0, edge: 0, // the side that is winning, when that next changes, and by how much: from -1 (left) to 1 (right)
});

// the struggle at `t` seconds: lurches from one side to the other and never quite repeats
export const upper = t => Math.tanh(1.8 * (Math.sin(t * 1.2) + .7 * Math.sin(t * 2.03 + 1)));

const {lerp, damp, randFloat: rand} = THREE.MathUtils, tow = new THREE.Vector2(), step = new THREE.Quaternion();
const force = new THREE.Vector3(), torque = new THREE.Vector3(), v = new THREE.Vector3();
const swing = (at, speed, to, dt) => { // a damped spring toward `to`
  speed.addScaledVector(v.copy(to).sub(at), SPRING ** 2 * dt).multiplyScalar(Math.exp(-2 * DAMP * SPRING * dt));
  at.addScaledVector(speed, dt);
};

// a chord is struck, as hard as `power` (0 to 1): the other hand wins it, and yanks the island its way. A falling island is knocked into another tumble
export function strike(tug, power) {
  tug.blow = Math.max(tug.blow, power);
  if (tug.loose) { tug.whirl.add(v.randomDirection().multiplyScalar(TOPPLE * power)); return null; }
  if (tug.strain > .1) tug.lead *= -1;
  const g = best(tug, tug.lead) ?? best(tug, -tug.lead); if (!g) return null;
  v.copy(g.dir); v.y *= LIFT; tug.speed.addScaledVector(v, KICK * power * g.pull);
  tug.spin.addScaledVector(v.crossVectors(g.foot, g.dir), WRENCH * power * g.pull);
  return g;
}

// anything at all changes in the sound, by `amount` (0 to 1): a shiver runs through the island and the hands, without a winner changing
export const stir = (tug, amount) => { tug.blow = Math.max(tug.blow, SHIVER * amount); };

// the island's fall through the sky, and its tumbling
function tumble(tug, dt, pace) {
  const {sky, roll, whirl, t} = tug;
  sky.y = damp(sky.y, tug.loose ? 1 : 0, tug.loose ? DROP : CATCH, dt);
  tug.plunge = damp(tug.plunge, tug.loose ? PLUMMET * pace : 0, tug.loose ? DROP : CATCH, dt);
  sky.x += tug.plunge * dt;
  if (!tug.loose) sky.z = damp(sky.z, 0, CATCH, dt);
  else if (sky.y > .95) sky.z = BELOW; // the clouds it fell through are gone by now, and the next ones come up from below
  else sky.z += tug.plunge * .5 * dt;
  if (tug.loose) { // gravity pulls every way at once: the axis wanders, and it spins faster and slower
    v.set(Math.sin(t * .83), .5 * Math.sin(t * .59 + 2), Math.sin(t * .71 + 4)).setLength(WHIRL * pace * (1 + .45 * Math.sin(t * 1.9)));
    whirl.lerp(v, 1 - Math.exp(-DROP * dt));
  } else { // back upright the short way round, without swinging past
    const s = Math.hypot(roll.x, roll.y, roll.z), way = roll.w < 0 ? -1 : 1;
    v.set(roll.x, roll.y, roll.z).multiplyScalar(s > 1e-6 ? way * 2 * Math.atan2(s, way * roll.w) / s : 0);
    whirl.addScaledVector(v, -(RIGHT ** 2) * dt).multiplyScalar(Math.exp(-2 * RIGHT * dt));
  }
  const turn = whirl.length();
  if (turn > 1e-6) roll.premultiply(step.setFromAxisAngle(v.copy(whirl).divideScalar(turn), turn * dt)).normalize();
}

// the hand on `side` that has hold of the island, if any
const best = (tug, side) => tug.grips.reduce((a, b) => b.side === side && b.pull > (a?.pull ?? 0) ? b : a, null);

// moves the island on by `dt` seconds under the hands' pulls. With a track playing, `sound` sets the pace and its chords settle who wins (strike)
export function haul(tug, dt, sound) {
  const pace = sound ? THREE.MathUtils.lerp(1, .35 + 1.3 * sound.loud, sound.level) : 1;
  tug.t += dt;
  const left = best(tug, -1), right = best(tug, 1);
  tug.strain = Math.min(left?.pull ?? 0, right?.pull ?? 0);
  if (tug.strain < .1) { // no fight: whoever has hold of it leads, and keeps the lead a while when another comes
    if (left || right) tug.lead = (right?.pull ?? 0) > (left?.pull ?? 0) ? 1 : -1;
    tug.until = tug.t + rand(...LEAD);
  } else if (tug.t > tug.until && !sound?.on) { tug.lead *= -1; tug.until = tug.t + rand(...LEAD); }
  tug.edge = damp(tug.edge, lerp(tug.lead, upper(tug.t), WAVER), 3, dt);
  force.set(0, 0, 0); torque.set(0, 0, 0);
  tug.grips.forEach((g, i) => {
    const alone = 1 - HEAVE / 2 + HEAVE / 2 * Math.sin(tug.t * 1.3 + i * 2), fight = .5 + .55 * g.side * tug.edge;
    g.power = g.pull * lerp(alone, fight, tug.strain);
    g.haul = HAUL * g.power;
    v.copy(g.dir); v.y *= LIFT;
    force.addScaledVector(v, g.haul);
    torque.addScaledVector(v.crossVectors(g.foot, g.dir), TWIST * g.power);
  });
  swing(tug.shift, tug.speed, force, dt);
  swing(tug.turn, tug.spin, torque, dt);
  const winner = tug.lead < 0 ? left : right; // only the winner tows it, so the clouds never dither between two hands
  tow.set(0, 0); if (winner) tow.set(winner.dir.x, winner.dir.z).setLength(TOW * pace * winner.power);
  tug.drift.lerp(tow, 1 - Math.exp(-dt / WEIGH));
  tug.travel.addScaledVector(tug.drift, dt);
  tumble(tug, dt, pace);
  tug.blow *= Math.exp(-4 * dt);
  tug.jolt = damp(tug.jolt, tug.blow, 25, dt); // lands within a frame or three, not in one jump
  const taut = SHUDDER * tug.strain * (1 - .6 * Math.abs(tug.edge)) * pace + RATTLE * tug.jolt; // worst when neither is winning
  tug.shake.set(Math.sin(tug.t * 37), Math.sin(tug.t * 43 + 1), Math.sin(tug.t * 31 + 2)).multiplyScalar(taut);
}
