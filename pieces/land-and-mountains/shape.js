// The world's shape as plain functions, with no scene objects, so the geometry builders and the tests share one definition.
import {MathUtils} from 'three';
import {ImprovedNoise} from 'three/addons/math/ImprovedNoise.js';

const noise = new ImprovedNoise(); // fixed permutation: the same island on every load
export const n = (x, z) => noise.noise(x, 0, z);

export const R = 30, DEEP = 35, CLOUD_Y = -63; // island radius; how far the rock hangs below it; height of the clouds' flat undersides, low enough that their tops slide under the rock

const {smoothstep, clamp, lerp} = MathUtils;

// the island's edge at angle a: broad bays and headlands, broken up by smaller ones
export function rim(a) {
  const x = Math.cos(a), z = Math.sin(a);
  return R * (1 + .18 * n(x * 1.3 + 5, z * 1.3 + 5) + .1 * n(x * 3.5 + 2, z * 3.5 + 2) + .05 * n(x * 9, z * 9 + 4));
}

// ridged noise the way water leaves rock: sharp crests that branch into spurs, each finer octave only where the one before it stands
// high, so the valleys stay smooth. About 0 to 1.6
function ridges(x, z) {
  let sum = 0, amp = 1, weight = 1;
  for (let i = 0; i < 6; i++, amp *= .5) {
    const s = Math.max(1 - 1.7 * Math.abs(n(x, z)), 0) ** 2 * weight;
    sum += amp * s; weight = clamp(s * 2, 0, 1);
    [x, z] = [1.64 * x - 1.22 * z + 3.1, 1.22 * x + 1.64 * z + 7.7]; // about twice as fine, and turned, so the octaves never line up
  }
  return sum;
}

// height of the top at (x, z); q is how far out toward the rim (0 middle, 1 edge). The range stands on the far (-z) side.
export function top(x, z, q) {
  const land = 1.5 * n(x * .05 + 3, z * .05) + .6 * n(x * .14, z * .14) + .2 * n(x * .4, z * .4);
  const wx = x + 5 * n(x * .07, z * .07 + 20), wz = z + 5 * n(x * .07 + 40, z * .07); // bent, so no crest runs straight
  const range = smoothstep(-wz, -8, 13) * (1 - smoothstep(q, .68, .98)); // rises from foothills and sinks to nothing at the rim
  if (!range) return land;
  const summit = .85 + .5 * n(x * .06 + 1.3, 5.5); // some peaks stand above the rest
  return land * (1 - .5 * range) + 20 * range * summit * (1 - Math.exp(-1.1 * ridges(wx * .06 + 7, wz * .06 + 3))); // eased off at the top, so none is a needle
}

// how far the rock hangs below the rim at (x, z): the mountains' own erosion turned upside down, so crags and spurs run down to a few
// hanging peaks. It falls away in a cliff at the rim and is deepest around the middle
export function under(x, z, q) {
  const wx = x + 5 * n(x * .07 + 60, z * .07), wz = z + 5 * n(x * .07, z * .07 + 80); // bent, like the range above
  const cliff = (1 - smoothstep(q, .86, 1)) * (1 + 1.1 * n(x * .16 + 4, z * .16) + .9 * n(x * .4, z * .4 + 6)), body = (1 - q) ** 1.05, summit = 1 + .9 * n(x * .08 + 9.3, z * .08 + 2.5);
  return DEEP * (.15 * cliff + .8 * body * summit * (.4 + .85 * (1 - Math.exp(-1.1 * ridges(wx * .065 + 21, wz * .065 + 13)))));
}

// how thick the cloud is at (x, z): nothing at or below 0, towering toward 1. The banks run long from left to right
export const cover = (x, z) => smoothstep(n(x * .014 + 30, z * .022) + .3 * n(x * .05, z * .06), -.04, .36);
