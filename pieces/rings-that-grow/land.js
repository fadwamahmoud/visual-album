// The land: contour rings on a breathing, drifting surface. Its GLSL (COMMON) and its JS mirror
// (height, warp, ground) must stay identical, so trees and walkers stand exactly on the lines.
import * as THREE from 'three';

export const TAU = Math.PI * 2;
export const LOOP = 32; // seconds for the land's own loop; time enters only through sin/cos of clock.t
export const TREES = 10, RAD = 6.5, CAM_R = 3; // RAD: field radius, reaching into the haze; CAM_R: how far the camera stands from the middle
export const DRIFT = 150; // seconds for the ring centre to wander its whole path
export const rr = (a, b) => a + (b - a) * Math.random();

export const clock = {t: .2 * TAU, life: 0}; // t: the land's loop phase; life: seconds lived, paced by the music

export const U = {
  uT: {value: 0}, uDrift: {value: 0}, uRelief: {value: 1}, uBreath: {value: 1},
  uInk: {value: new THREE.Color('#15191c')}, uNear: {value: 1}, uFar: {value: 8.5},
  uTr: {value: Array.from({length: TREES}, () => new THREE.Vector4())},
};

export const COMMON = `
  uniform float uDrift,uRelief,uBreath;           // centre's place on its slow path; how high the land heaves (bass); how much the lines breathe (highs)
  uniform vec4 uTr[${TREES}];                     // per tree: land x, y, swell
  float h(vec4 p){p=fract(p*vec4(.1031,.1030,.0973,.1099));p+=dot(p,p.wzxy+33.33);return fract((p.x+p.y)*(p.z+p.w));}
  float n3(vec4 i,vec3 f){vec2 o=vec2(0,1);
    return mix(mix(mix(h(i),h(i+o.yxxx),f.x),mix(h(i+o.xyxx),h(i+o.yyxx),f.x),f.y),mix(mix(h(i+o.xxyx),h(i+o.yxyx),f.x),mix(h(i+o.xyyx),h(i+o.yyyx),f.x),f.y),f.z);}
  float n4(vec4 p){vec4 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);return mix(n3(i,f.xyz),n3(i+vec4(0,0,0,1),f.xyz),f.w)*2.-1.;}
  float height(vec2 xy){vec2 T=vec2(cos(uT),sin(uT));vec4 w=vec4(xy*.9+40.,T*.6+1.);return uRelief*.5*(n4(w)+.35*n4(w*2.3));}
  vec2 warp(vec2 m){                              // where a point of the land is right now: rings breathe, the centre wanders
    float R=max(length(m),1e-4),lag=uT-(R-.07)/${RAD}*6.;vec2 d=m/R,L=vec2(cos(lag),sin(lag));
    vec4 q=vec4(d*(R*.6+1.)+4.,L*.55+9.);
    return d*(R+.22*uBreath*(n4(q)+.4*n4(q*2.1))*min(1.,R*2.))+vec2(1.2*sin(uDrift),.8*sin(2.*uDrift+1.))*exp(-R*R/4.5);
  }
  vec3 place(vec2 m){                             // rings, trees and walkers all stand on the land through here
    vec2 xy=warp(m);float z=height(xy);
    for(int i=0;i<${TREES};i++){vec2 d=m-uTr[i].xy;z+=uTr[i].z*exp(-dot(d,d)/.012);} // the land swells where a tree pushes through
    return vec3(xy,z);
  }
  vec3 ring(float r,float s){float a=.9+s*6.2831853;return place(vec2(cos(a),sin(a))*(.07+${RAD}*r));}
`;
// ink fades into the haze with distance; shared by every line and body
export const FOG_FRAG = 'uniform vec3 uInk;varying float vFog;void main(){gl_FragColor=vec4(uInk,mix(1.,.05,vFog));\n#include <colorspace_fragment>\n}';

export function makeRings() {
  const RINGS = 150, N = 560, a = [];
  for (let i = 0; i < RINGS; i++) for (let j = 0; j < N; j++) a.push(j / N, i / (RINGS - 1), 0, (j + 1) / N, i / (RINGS - 1), 0);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(a, 3));
  const rings = new THREE.LineSegments(g, new THREE.ShaderMaterial({uniforms: U, transparent: true, depthTest: false, fragmentShader: FOG_FRAG, vertexShader: `
    uniform float uT,uNear,uFar;varying float vFog;
  ${COMMON}  void main(){
      vec4 mv=modelViewMatrix*vec4(ring(position.y,position.x),1.);
      vFog=smoothstep(uNear,uFar,-mv.z);
      gl_Position=projectionMatrix*mv;
    }`}));
  rings.frustumCulled = false; // the shader moves every vertex; the CPU bounds mean nothing
  return rings;
}

// ---------- the same land in JS, so the page can feel the slope ----------
const fract = x => x - Math.floor(x), mix = (a, b, k) => a + (b - a) * k;
const hash = (a, b, c, d) => { let x = fract(a * .1031), y = fract(b * .1030), z = fract(c * .0973), w = fract(d * .1099);
  const k = x * (w + 33.33) + y * (z + 33.33) + z * (x + 33.33) + w * (y + 33.33); x += k; y += k; z += k; w += k; return fract((x + y) * (z + w)); };
export function noise4(p) {
  const i = p.map(Math.floor), f = p.map((v, k) => { const q = v - i[k]; return q * q * q * (q * (q * 6 - 15) + 10); });
  const n3 = w => { const h = (a, b, c) => hash(i[0] + a, i[1] + b, i[2] + c, i[3] + w);
    return mix(mix(mix(h(0, 0, 0), h(1, 0, 0), f[0]), mix(h(0, 1, 0), h(1, 1, 0), f[0]), f[1]), mix(mix(h(0, 0, 1), h(1, 0, 1), f[0]), mix(h(0, 1, 1), h(1, 1, 1), f[0]), f[1]), f[2]); };
  return mix(n3(0), n3(1), f[3]) * 2 - 1;
}
export const height = (x, y) => { const t = clock.t, w = [x * .9 + 40, y * .9 + 40, Math.cos(t) * .6 + 1, Math.sin(t) * .6 + 1]; return U.uRelief.value * .5 * (noise4(w) + .35 * noise4(w.map(v => v * 2.3))); };
export function warp(mx, my) { // same as the shader's warp()
  const R = Math.max(Math.hypot(mx, my), 1e-4), dx = mx / R, dy = my / R, lag = clock.t - (R - .07) / RAD * 6, k = R * .6 + 1;
  const q = [dx * k + 4, dy * k + 4, Math.cos(lag) * .55 + 9, Math.sin(lag) * .55 + 9], e = Math.exp(-R * R / 4.5);
  const disp = .22 * U.uBreath.value * (noise4(q) + .4 * noise4(q.map(v => v * 2.1))) * Math.min(1, R * 2);
  return [dx * (R + disp) + 1.2 * Math.sin(U.uDrift.value) * e, dy * (R + disp) + .8 * Math.sin(2 * U.uDrift.value + 1) * e];
}
export function ground(mx, my) { // height of the land at a land point, tree swells included
  let z = height(...warp(mx, my));
  for (const b of U.uTr.value) z += b.z * Math.exp(-((mx - b.x) ** 2 + (my - b.y) ** 2) / .012);
  return z;
}
