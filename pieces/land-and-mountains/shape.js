// The world's shape as plain functions, with no scene objects, so the geometry builders and the tests share one definition.
import {MathUtils} from 'three';
import {ImprovedNoise} from 'three/addons/math/ImprovedNoise.js';

const noise = new ImprovedNoise(); // fixed permutation: the same island on every load
export const n = (x, z) => noise.noise(x, 0, z);

export const R = 30, DEEP = 30, CLOUD_Y = -48; // island radius; how far the rock hangs below it; height of the cloud layer

// the island's edge at angle a
export const rim = a => R * (1 + .18 * n(Math.cos(a) * 1.3 + 5, Math.sin(a) * 1.3 + 5));

// height of the top at (x, z); q is how far out toward the rim (0 middle, 1 edge). The range stands on the far (-z) side.
export function top(x, z, q) {
  const land = .8 * n(x * .08, z * .08) + .2 * n(x * .3, z * .3);
  let ridge = 0, amp = 1, f = .07;
  for (let i = 0; i < 4; i++, amp *= .5, f *= 2.1) ridge += amp * (1 - Math.abs(n(x * f + 7, z * f + 3))) ** 2; // sharp crests
  return land + MathUtils.smoothstep(-z, 2, 18) * (1 - MathUtils.smoothstep(q, .7, .97)) * 9 * ridge; // the range sinks to nothing at the rim
}

// how far below the top the rock hangs at (x, z), angle a, rim fraction q: nothing at the rim, deepest at the tip
export function hang(x, z, a, q) {
  const lobes = 1 + .35 * n(Math.cos(a) * 2 + 9, Math.sin(a) * 2 + 9) + .15 * n(x * .2, z * .2); // uneven, craggy hang
  return DEEP * (1 - q) ** .8 * lobes;
}

// whether the cloud layer is thick at (x, z)
export const thick = (x, z) => n(x * .018 + 30, z * .03) + .4 * n(x * .06, z * .08) > .15;
