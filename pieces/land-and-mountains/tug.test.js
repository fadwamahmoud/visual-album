import test from 'node:test';
import assert from 'node:assert/strict';
import {Quaternion} from 'three';
import {makeTug, haul} from './tug.js';

const hold = (tug, i, side, pull) => { const g = tug.grips[i]; g.side = side; g.dir.set(.7 * side, .7, 0); g.foot.set(25 * side, 4, 0); g.pull = pull; };
const run = (tug, seconds, dt, each = () => {}) => { for (let t = 0; t < seconds; t += dt) { haul(tug, dt); each(); } };

test('a lone hand drags the island its way and tips up the corner it holds; let go, the island swings past and settles', () => {
  for (const side of [-1, 1]) for (const dt of [1 / 120, .1]) { // .1 is the longest step the loop takes
    const tug = makeTug(); let past = 0;
    hold(tug, 0, side, 1); run(tug, 8, dt);
    assert.ok(tug.shift.x * side > 1 && tug.shift.x * side < 4, `dragged ${tug.shift.x.toFixed(1)}`);
    assert.ok(tug.turn.z * side > .02, 'the near corner rises'); assert.equal(tug.strain, 0);
    hold(tug, 0, side, 0); run(tug, 12, dt, () => past = Math.min(past, tug.shift.x * side));
    assert.ok(past < -.1, 'swings past'); assert.ok(tug.shift.length() < .01 && tug.turn.length() < .001, 'settles');
  }
});

test('two hands fight: the lead keeps changing, the island goes with it, and never runs away', () => {
  const tug = makeTug(); let left = 0, right = 0, leads = 0, last = 0;
  hold(tug, 0, -1, 1); hold(tug, 1, 1, 1);
  run(tug, 60, 1 / 60, () => {
    left = Math.min(left, tug.shift.x); right = Math.max(right, tug.shift.x);
    if (Math.sign(tug.edge) !== last) { leads++; last = Math.sign(tug.edge); }
    assert.ok(tug.shift.length() < 7 && tug.turn.length() < .3);
  });
  assert.equal(tug.strain, 1); assert.ok(leads >= 8 && leads <= 16, `${leads} changes of lead`);
  assert.ok(left < -1.5 && right > 1.5, `dragged from ${left.toFixed(1)} to ${right.toFixed(1)}`);
});

test('the island is towed the way of the one hand that is winning, steadily, and glides to a stop when let go', () => {
  const tug = makeTug(); let since = 0, lead = tug.lead, won = new Set(), before = tug.drift.clone();
  hold(tug, 0, -1, 1); run(tug, 6, 1 / 60);
  assert.ok(tug.drift.x < -5 && tug.travel.x < -20, 'a lone hand tows it its way');
  hold(tug, 1, 1, 1); before.copy(tug.drift);
  run(tug, 60, 1 / 60, () => {
    if (tug.lead !== lead) { lead = tug.lead; since = 0; } else since += 1 / 60;
    assert.ok(tug.drift.distanceTo(before) < .4, 'no jolts'); before.copy(tug.drift);
    if (since > 2.5) { won.add(lead); assert.ok(tug.drift.x * lead > 2 && tug.edge * lead > 0, 'goes with the winner'); }
  });
  assert.equal(won.size, 2, 'each wins in turn');
  hold(tug, 0, -1, 0); hold(tug, 1, 1, 0); run(tug, 12, 1 / 60);
  assert.ok(tug.drift.length() < .01);
});

test('with no hand on it the island falls and tumbles; a hand reaching for it has it upright and still in time', () => {
  for (const dt of [1 / 60, .1]) {
    const tug = makeTug(), upright = new Quaternion(); let most = 0, fell = 0;
    run(tug, 5, dt); assert.equal(tug.sky.x, 0, 'does not fall before the hands have come'); assert.ok(tug.roll.angleTo(upright) < 1e-6);
    const loose = () => { tug.loose += dt; most = Math.max(most, tug.roll.angleTo(upright)); assert.ok(tug.sky.x >= fell); fell = tug.sky.x; };
    tug.loose = dt; run(tug, 8, dt, loose);
    assert.ok(fell > 300 && tug.sky.y > .95, `fell ${fell.toFixed(0)}`); assert.ok(most > 2, `tumbled ${most.toFixed(1)}`);
    assert.ok(tug.sky.z < 0, 'the next clouds wait below');
    tug.loose = 0; run(tug, 3.5, dt); // the shortest time from a hand's first pull on it to being all the way in
    assert.ok(tug.roll.angleTo(upright) < .05, `still ${tug.roll.angleTo(upright).toFixed(2)} off`); assert.ok(tug.sky.y < .01 && tug.plunge < 1);
    const at = tug.sky.x; run(tug, 10, dt); assert.ok(tug.sky.x - at < 1 && Math.abs(tug.sky.z) < .1, 'settles');
  }
});
