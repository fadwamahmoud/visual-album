// The air rushing past while the island falls: thin lines, dead vertical on screen, that stream upward all around it, one draw call. They have no length until it drops.
import * as THREE from 'three';
import {heard, PAST} from './music.js';

const COUNT = 780, NEAR = 42, FAR = 170, CLEAR = 18; // how many; how close to the island's axis and how far out they run; how far they keep from the camera's path
const LOW = -190, HIGH = 170; // each runs up from here to here, then round again: past what even a tall phone screen can see
const LONG = [14, 62]; // their length at full speed

// `sky`: how far the island has fallen and how freely it is falling (tug.js); `camR`: how far out the camera stands
export function makeStreaks(fog, inkColor, sky, camR) {
  const {randFloat: rand, lerp} = THREE.MathUtils, at = [], end = [];
  while (end.length < COUNT * 2) {
    const a = rand(0, 2 * Math.PI), r = lerp(NEAR, FAR, Math.random() ** 1.5), x = Math.sin(a) * r, z = Math.cos(a) * r;
    if (z > 0 && Math.abs(r - camR) < CLEAR) continue; // one this close would slash across the whole frame
    const y = rand(0, HIGH - LOW), long = rand(...LONG), late = rand(.1, .6); // late: how far into the fall it shows up
    at.push(x, y, z, x, y, z); end.push(0, long, late, 1, long, late);
  }
  const geo = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(at, 3)).setAttribute('end', new THREE.Float32BufferAttribute(end, 3));
  const lines = new THREE.LineSegments(geo, new THREE.ShaderMaterial({
    uniforms: {uInk: {value: new THREE.Color(inkColor)}, uGround: {value: fog.color}, uNear: {value: fog.near}, uFar: {value: fog.far}, uSky: {value: sky}, ...heard},
    vertexShader: `attribute vec3 end;uniform float uNear,uFar;uniform vec3 uSky;uniform sampler2D uHeard;uniform float uRow,uSing;varying float vInk;
      void main(){float sung=texture2D(uHeard,vec2(fract(position.x*.713),(uRow+.5)/${PAST.toFixed(1)})).r,loud=mix(1.,.3+1.3*sung,uSing); // each line has a pitch of its own, and grows with it while a track plays
        float on=smoothstep(end.z,end.z+.35,uSky.y)*loud,y=mod(position.y+uSky.x,${(HIGH - LOW).toFixed(1)});
        vec4 c=viewMatrix*vec4(position.x,${LOW.toFixed(1)}+y-(1.-end.x)*end.y*on,position.z,1.);
        vInk=end.x*min(on,1.)*(1.-smoothstep(uNear,uFar,-c.z));gl_Position=projectionMatrix*c;
        vec4 mid=projectionMatrix*viewMatrix*vec4(position.x,0.,position.z,1.); // the camera looks down a little, which would splay them, so each stays at the same x all the way up
        gl_Position=mid.w>1.?vec4(mid.x/mid.w*gl_Position.w,gl_Position.yzw):vec4(0.,0.,2.,1.);}`, // inked at the head, fading out down the tail
    fragmentShader: `uniform vec3 uInk,uGround;varying float vInk;\nvoid main(){gl_FragColor=vec4(mix(uGround,uInk,pow(vInk,.65)),1.);\n#include <colorspace_fragment>\n}`,
  }));
  lines.frustumCulled = false; // the shader moves them
  return lines;
}
