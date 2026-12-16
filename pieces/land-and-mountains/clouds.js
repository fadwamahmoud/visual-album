// Banks of cumulus far below the island: heaps of round puffs, small ones budding from large ones. Each puff is the half
// of a sphere that faces the camera, whichever way that is, with its outline drawn in the fragment shader. All of them are one draw call.
import * as THREE from 'three';
import {heard, PAST} from './music.js';
import {cover, CLOUD_Y} from './shape.js';

const SIZE = 420, GAP = 20, RADIUS = 16; // how far the clouds spread; spacing of the largest puffs, and their radius where the cloud is thickest
const BUDS = [7, 3], SHRINK = .52; // puffs growing on each large one, then on each of those; how much smaller each generation is
const SEGMENTS = 24, RINGS = 3; // of each half sphere; the shader rounds its edge off, so few will do
const NEAR = 70, VIEW = [0, 23, 84]; // nothing nearer than this z is ever in view; about where the camera stands
const RIM = 30; // puffs shrink away this close to the edges of the spread, so none pops as it comes round again
const BREATHE = .13; // how much a puff swells with its own pitch while a track plays
const HATCH = .9; // height between the lines that shade the undersides

// every puff as x, y, z, radius, nearest first, so the GPU can skip what the near ones hide
export function puffs() {
  const out = [];
  let seed = 1;
  const rand = (a, b) => { seed = seed * 16807 % 2147483647; return a + (b - a) * seed / 2147483647; }; // the same clouds on every load
  const grow = (x, y, z, r, generation) => {
    out.push([x, y, z, r]);
    for (let i = 0; i < (BUDS[generation] ?? 0); i++) {
      const a = rand(0, 2 * Math.PI), up = rand(.1, .95), flat = Math.sqrt(1 - up * up) * r; // somewhere on the upper half
      grow(x + Math.cos(a) * flat, y + up * r * .8, z + Math.sin(a) * flat, r * SHRINK * rand(.75, 1.2), generation + 1);
    }
  };
  for (let i = -SIZE / 2; i < SIZE / 2; i += GAP) for (let j = -SIZE / 2; j < NEAR; j += GAP) {
    const x = i + rand(0, GAP), z = j + rand(0, GAP), thick = cover(x, z), size = rand(.7, 1.15);
    if (thick > .1) grow(x, CLOUD_Y, z, RADIUS * Math.sqrt(thick) * size, 0);
  }
  const away = p => Math.hypot(p[0] - VIEW[0], p[1] - VIEW[1], p[2] - VIEW[2]);
  const large = out.filter(p => p[3] > RADIUS / 2), buried = p => large.some(o => o[3] > p[3] && Math.hypot(o[0] - p[0], o[1] - p[1], o[2] - p[2]) + p[3] < o[3]);
  return new Float32Array(out.filter(p => !buried(p)).sort((a, b) => away(a) - away(b)).flat());
}

// `travel`: how far the island has come over them, in x and z. They slide back by as much, each puff coming round again on the far side, so they never run out.
// `sky`: when it falls, how freely and how far they have risen to meet it (tug.js); they rush up and melt away, and gather again below when it is caught
export function makeClouds(fog, inkColor, travel, sky) {
  const disc = new THREE.RingGeometry(0, 1, SEGMENTS, RINGS), geo = new THREE.InstancedBufferGeometry().setAttribute('position', disc.attributes.position).setIndex(disc.index);
  geo.setAttribute('puff', new THREE.InstancedBufferAttribute(puffs(), 4));
  const material = new THREE.ShaderMaterial({
    uniforms: {uInk: {value: new THREE.Color(inkColor)}, uGround: {value: fog.color}, uNear: {value: fog.near}, uFar: {value: fog.far}, uTravel: {value: travel}, uSky: {value: sky}, ...heard},
    vertexShader: `attribute vec4 puff;uniform float uNear,uFar;uniform vec2 uTravel;uniform vec3 uSky;uniform sampler2D uHeard;uniform float uRow,uSing;varying vec2 vP;varying float vY,vFog;
      const vec2 LOW=vec2(${(-SIZE / 2).toFixed(1)}),SPAN=vec2(${SIZE.toFixed(1)},${(SIZE / 2 + NEAR).toFixed(1)});
      void main(){vec2 on=mod(puff.xz-uTravel-LOW,SPAN),rim=min(on,SPAN-on);float whole=smoothstep(0.,${RIM.toFixed(1)},min(rim.x,rim.y))*(1.-smoothstep(0.,.4,uSky.y-.5*fract(puff.x))),r=puff.w*whole*(1.+${BREATHE.toFixed(2)}*uSing*texture2D(uHeard,vec2(fract(puff.z*.37),(uRow+.5)/${PAST.toFixed(1)})).r);
        on+=LOW;vec4 c=viewMatrix*vec4(on.x,puff.y+uSky.z,on.y,1.);float q=length(position.xy),a=min(q,1.)*1.5707963;vFog=1.-(1.-smoothstep(uNear,uFar,-c.z))*smoothstep(0.,.4,whole); // fades as it shrinks, or it would end as a speck
        
        vP=q>0.?position.xy/q*sin(a)*${(1 / Math.cos(Math.PI / SEGMENTS)).toFixed(5)}:vec2(0.); // a touch wide, so the true circle fits inside the disc's straight edges
        vY=puff.y+vP.y*r;c.xy+=vP*r;gl_Position=projectionMatrix*c;
        c.z+=cos(a)*r;vec4 front=projectionMatrix*c;gl_Position.z=front.z/front.w*gl_Position.w;}`,
    // only the depth bulges into a half sphere: the disc stays flat on screen, which keeps its outline an exact circle
    // ink along the top of the outline, and level lines low on the side away from the light; ground colour elsewhere, so a puff hides those behind it
    fragmentShader: `uniform vec3 uInk,uGround;varying vec2 vP;varying float vY,vFog;
      void main(){float d=length(vP),px=(1.-d)/fwidth(d),s=vY/${HATCH.toFixed(2)},level=abs(fract(s)-.5)/fwidth(s);
        float edge=(1.-smoothstep(0.,1.,abs(px-1.)))*smoothstep(-.3,.35,vP.y);
        float shade=(1.-smoothstep(0.,1.,level))*smoothstep(.15,.7,dot(vP,vec2(.8,-.45)))*smoothstep(-.75,-.2,vP.y)*.7;
        gl_FragColor=vec4(mix(uGround,uInk,max(edge,shade)*(1.-vFog)),1.);\n#include <colorspace_fragment>\n}`,
  });
  const mesh = new THREE.Mesh(geo, material);
  mesh.frustumCulled = false; // the geometry's own bounds are one quad's
  return mesh;
}
