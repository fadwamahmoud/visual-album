// The field around each pointer finger: it lifts the island's own lines off the surface and draws them up into the fingertip,
// crackling like static. While a track plays, the same lines also draw its sound: the spectrum runs back over the land from its near edge, low on the left and high on the right. It runs in the island lines' vertex shader; hands.js says where each fingertip is and how strong it pulls.
import * as THREE from 'three';
import {heard, PAST} from './music.js';
import {R} from './shape.js';

export const SLOTS = 4; // one per hand
const CATCH = 3.2, SPREAD = 2.8; // lines this close to the foot of the field can reach the finger; how quickly the pull dies off beyond
const FRONT = 12; // how much nearer a fully lifted line counts as, so the land doesn't hide it
const STRUNG = 101, ROPES = .12, SAG = 2; // only the land's lines, which come first, are strung between two fighting hands; roughly what share of them; how deep they hang
const JAG = 1.1, TREMBLE = .16; // how far the static throws a lifted line; how much the ground around it shivers

const SWELL = 3.4, RUN = 1.5; // how high the loudest pitch lifts the land; how many moments of the sound lie between one row and the next
const RINGS = 3, SPLASH = 2.6, SPEED = 26; // a struck chord runs out from the hand's hold as a ring: how many at once, how high, how fast (units a second)

export const makeField = () => ({
  ...heard, uStatic: {value: 1}, uRing: {value: Array.from({length: RINGS}, () => new THREE.Vector4(0, 0, 99, 0))}, // how wild the static is; where each ring began (x and z), how long ago, and how strong it is
  uTip: {value: Array.from({length: SLOTS}, () => new THREE.Vector4())}, // fingertip, and pull from 0 to 1
  uFoot: {value: Array.from({length: SLOTS}, () => new THREE.Vector3())}, // the point of the island it pulls on
  uTime: {value: 0},
  uRope: {value: [new THREE.Vector3(), new THREE.Vector3()]}, uDuel: {value: new THREE.Vector2()}, // the left and right fingertips while two hands fight; how hard, and who is winning, from -1 (left) to 1 (right)
});

const PARS = `
  attribute float line;                            // which line of the drawing this vertex is on
  uniform vec4 uTip[${SLOTS}];uniform vec3 uFoot[${SLOTS}];uniform float uTime;uniform vec3 uRope[2];uniform vec2 uDuel;
  uniform sampler2D uHeard;uniform float uRow,uSing,uStatic;uniform vec4 uRing[${RINGS}];
  vec3 hash(vec2 p){vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));q+=dot(q,q.yxz+33.33);return fract((q.xxy+q.yzz)*q.zyx);}
  float lifted=0.,sung=0.; // how far off the surface the field has this vertex, and how loud its pitch was as the sound went by, both from 0 to 1
  vec3 lift(vec3 p){
    vec3 moved=p;float beat=uTime*5.,tick=floor(mod(uTime*14.,997.));
    for(int i=0;i<${SLOTS};i++){
      float s=uTip[i].w;if(s<=0.)continue;
      // every line has its own threshold, and it keeps changing: lines snap across one by one as the hand nears, and drop back at random
      float b=floor(beat),own=mix(hash(vec2(line,mod(b,997.))).x,hash(vec2(line,mod(b+1.,997.))).x,smoothstep(.5,1.,fract(beat)));
      float d=distance(p,uFoot[i]),caught=max(smoothstep(own*.9,own*.9+.25,s),.12*s);
      float w=caught*exp(-max(d-${CATCH.toFixed(1)},0.)/${SPREAD.toFixed(1)});
      lifted=max(lifted,w);
      vec3 jolt=hash(vec2(float(gl_VertexID),tick))*2.-1.;
      moved+=(uTip[i].xyz-p)*w+jolt*s*uStatic*(${(JAG * 4).toFixed(2)}*w*(1.-w)+${TREMBLE.toFixed(2)}*exp(-d/10.)); // the static is pinned at both ends
    }
    if(line<${STRUNG.toFixed(1)}){
      float inland=smoothstep(1.,.6,length(p.xz)/${R.toFixed(1)}),ago=1.+max(${R.toFixed(1)}*1.1-p.z,0.)*${(RUN * 100 / 2.4 / R).toFixed(3)}; // 100 rows over 2.4 R
      if(uSing>0.){sung=texture2D(uHeard,vec2(p.x/${(2 * R).toFixed(1)}+.5,(uRow-ago+.5)/${PAST.toFixed(1)})).r*uSing;moved.y+=${SWELL.toFixed(2)}*sung*sung*inland*(1.-lifted);}
      for(int i=0;i<${RINGS};i++){float from=distance(p.xz,uRing[i].xy)-uRing[i].z*${SPEED.toFixed(1)};moved.y+=${SPLASH.toFixed(2)}*uRing[i].w*exp(-from*from*.12-uRing[i].z*1.3)*inland*(1.-lifted);}
    }
    // while two hands fight, a few lines at a time are strung from one fingertip to the other, with a knot of static that slides toward the loser
    if(uDuel.x>0.&&line<${STRUNG.toFixed(1)}){
      vec3 rope=uRope[1]-uRope[0];float u=clamp(dot(p-uRope[0],rope)/dot(rope,rope),0.,1.),b=floor(beat*.4);
      float own=mix(hash(vec2(line,mod(b,997.)+7.)).y,hash(vec2(line,mod(b+1.,997.)+7.)).y,smoothstep(.6,1.,fract(beat*.4)));
      float w=smoothstep(1.-${ROPES.toFixed(2)},1.-${ROPES.toFixed(2)}*.6,own)*uDuel.x;
      float knot=smoothstep(.16,0.,abs(u-.5+.36*uDuel.y)),c=u*30.,seg=floor(c);
      vec3 jag=mix(hash(vec2(seg+line*31.,tick)),hash(vec2(seg+1.+line*31.,tick)),fract(c))*2.-1.;
      vec3 to=uRope[0]+rope*u+vec3(0.,-${SAG.toFixed(1)}*4.*u*(1.-u),0.)+jag*(.6+4.2*knot)*smoothstep(0.,.06,u*(1.-u));
      moved=mix(moved,to,w);lifted=max(lifted,w);
    }
    return moved;
  }`;

// a chord struck at `foot`, as hard as `power`: the oldest ring starts again there
export function splash(field, foot, power) {
  field.uRing.value.reduce((a, b) => b.z > a.z ? b : a).set(foot.x, foot.z, 0, power);
}

// the line material `ink`, with its vertices lifted by the field
export function charged(ink, field) {
  const m = ink.clone();
  m.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, field);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\n${PARS}`).replace('#include <begin_vertex>', 'vec3 transformed=lift(position);vColor.rgb*=1.-max(.75*lifted,.6*sung*sung);')
      // a lifted line counts as nearer than it is, or the mountain it is pulled through would hide it
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 front=projectionMatrix*vec4(mvPosition.xy,mvPosition.z+${FRONT.toFixed(1)}*lifted,1.);gl_Position.z=front.z/front.w*gl_Position.w;`);
  };
  return m;
}
