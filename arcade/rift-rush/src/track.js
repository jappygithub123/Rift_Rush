import * as THREE from 'three';
import { dimensionAt, sample } from './race.js';
import { createPortals } from './portals.js';
import { dimensionColors } from './worlds.js';

// Markings are evaluated in metres, so they curve with the actual collision surface.
const ROAD = 0, STRIPE = 1, BOOST = 2, JUMP = 3, NEEDLE = 4, FLIP = 5, EXIT = 6;
const RAIL = 7, PORTAL = 8, BRACE = 9;

const vertexShader = /* glsl */ `
  attribute vec4 road;
  attribute vec3 marking;
  attribute vec3 tint;
  varying vec4 vRoad;
  varying vec3 vMark;
  varying vec3 vTint;
  varying vec3 vWorld;
  void main() {
    vRoad = road; // cross-section, distance along path, half width, tube flag
    vMark = marking;
    vTint = tint;
    vWorld = position;
    gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.);
  }`;

const fragmentShader = /* glsl */ `
  varying vec4 vRoad;
  varying vec3 vMark;
  varying vec3 vTint;
  varying vec3 vWorld;
  uniform vec3 ball, needleColor, flipColor;
  uniform float seconds, beat;

  // Signed distance to the nearest edge of a hex tile, plus its centre.
  vec3 hex(vec2 p) {
    vec2 pitch = vec2(1.7320508, 1.);
    vec2 a = p - pitch * floor(p / pitch + .5);
    vec2 b = p - pitch * (floor(p / pitch) + .5);
    vec2 q = dot(a,a) < dot(b,b) ? a : b;
    float edge = max(dot(abs(q), vec2(.8660254,.5)), abs(q.y));
    return vec3(.5 - edge, p - q);
  }
  float line(float d, float halfWidth, float px) {
    return 1. - smoothstep(halfWidth - px, halfWidth + px, abs(d));
  }
  float repeatDist(float d, float pitch) {
    return abs(mod(d + .5 * pitch, pitch) - .5 * pitch);
  }
  float pulse(float d) {
    return 1. / (1. + d*d);
  }

  vec3 surface(float dist, float x, float s, float w, float kind) {
    bool pipe = vRoad.w > .5;
    float px = max(.001, fwidth(x) * .55);
    float py = max(.002, fwidth(s) * .55);
    float faint = 1. - smoothstep(100., 480., dist);
    float side = w - abs(x);
    float ripple = pulse(repeatDist(s - seconds * 54., 167.) * .16);
    vec3 glow = vTint;
    vec3 dark = vec3(.003,.004,.021);
    // Specular streaks on the enamel, with a warmer reflection towards the apex.
    float shade = sin(.12*s + x*.32 + seconds*.35);
    float shine = pulse(x*.38 - 1.7*shade);
    vec3 base = dark + vec3(.068,.015,.098) * shine * (.54 + .46 * shade);
    base += glow * (.009 + .034 * ripple + .006 * beat);
    if (dist < 480.) {
      float tile = pipe ? w * 6.2831853 / (17. * 1.7320508) : 2.45;
      vec3 cell = hex(vec2(x, s) / tile);
      float rim = cell.x;
      float aa = clamp(max(px, py) / 2.45, .001, .5);
      float edge = line(rim, .008, aa) * min(1., .024 / aa);
      float heat = .5 + .5 * sin(dot(cell.yz, vec2(.75,.31)) - 2.1*seconds);
      vec3 delta = vWorld - ball;
      float d2 = dot(delta, delta);
      float proximity = 1. / (1. + .18*d2);
      vec3 ink = mix(glow, vec3(.85,.95,1.), .055 * heat);
      float bevel = pulse(22. * rim);
      base += faint * ink * (
        (.030 + heat*.035) * bevel +
        (.21 + .15*heat + .48*ripple + 1.9*proximity) * edge +
        proximity * (.23 + bevel*.64) + .005*heat
      );
      // Contact darkening fades out as soon as the ball leaves the deck.
      base *= 1. - .82 * (1. - smoothstep(.96, 2.15, d2));
    }

    // On the inside of a tube run twin twisted light guides around the walls.
    float rail = pipe ? repeatDist(x - .20*s - seconds*1.6, w*1.5707963) : side;
    if (pipe) {
      base += glow * (.11 * pulse(rail*1.7) + .72 * line(rail,.075,px));
      float rib = repeatDist(s, 37.);
      base += (glow + .22) * line(rib, .14, py) * faint;
      base += glow * .3 * pulse(rib * 1.85);
      // Recessed ferrules alternate with the thin guidance rings. Keep the
      // relief in the shader so a tube remains rideable at every angle.
      float collar = repeatDist(s, 111.);
      float slot = repeatDist(x, w * .39269908);
      float brushed = pulse((collar-.93)*7.);
      vec3 alloy = vec3(.016,.017,.041) + vec3(.16,.18,.23) * brushed;
      alloy += glow * .16 * line(collar-1.6, .05, py);
      alloy += (glow+.21) * line(collar-.47,.19,py) * line(slot,1.3,px);
      alloy += vec3(.58,.8,1.) * line(slot,.08,px) * line(collar-1.12,.36,py);
      base = mix(base, alloy, line(collar-.99,.8,py) * faint);
    } else {
      float wash = pulse(side * .75);
      float mark = line(repeatDist(s + .7 * side, 5.), .78, py);
      base += glow * (wash*(.25 + .22*ripple) + .8*line(side,.16,px));
      base += (glow+.2) * line(side-.63,.046,px) * (.44 + .55*mark);
      base += (.44 + glow) * line(side-1.09,.115,px) * mark * faint;
    }

    if (kind == ${STRIPE}.) {
      vec2 uv = floor(vec2(x, s) * .85);
      float checker = mod(uv.x + uv.y, 2.);
      base = mix(base, mix(dark, vec3(.87,.97,1.), checker), .84 * faint);
    } else if (kind > ${STRIPE}.) {
      bool gate = kind == ${NEEDLE}. || kind == ${FLIP}.;
      float offset = x - vMark.y;
      vec3 accent = kind == ${NEEDLE}. ? needleColor :
                    kind == ${FLIP}. ? flipColor :
                    kind == ${BOOST}. ? vec3(.035,1.,.45) :
                    kind == ${EXIT}. ? vec3(.17,.95,1.) : glow;
      float halfPad = gate ? 2.35 : kind == ${BOOST}. ? vMark.z :
                      kind == ${EXIT}. ? w * .36 : .72*w;
      float lane = line(offset, halfPad, px);
      float pitch = kind == ${EXIT}. ? 13. : gate ? 7. : 5.5;
      float notch = repeatDist(s + .54 * abs(offset), pitch);
      float arrow = line(notch, .58, py) * line(offset, halfPad*.84, px);
      base += lane * ((accent+.22) * (.97*arrow + .38 * pulse(notch*1.9))
                     + accent * (.14 + .3*ripple));
      base += accent * (line(abs(offset)-halfPad,.09,px) + .28*pulse((abs(offset)-halfPad)*2.));
    }
    // Preserve course identity at great distances without shimmering thin lines.
    if (!pipe) {
      base += (glow+.21) * line(side, 1.4, px) * smoothstep(135.,285.,dist);
    }
    return mix(base, vTint * .18 + dark, smoothstep(305., 1280., dist));
  }

  vec3 trim(float dist, float u, float s, float kind) {
    float a = abs(u);
    float px = min(.38, max(.002, .48 * fwidth(u)));
    float py = max(.002, .5 * fwidth(s));
    float seam = repeatDist(s, kind == ${PORTAL}. ? 3.2 : 8.);
    float strobe = line(seam, .54, py);
    float powered = 1. + beat * .23 + pulse(repeatDist(s - seconds*60.,96.)*.24);
    vec3 metal = vec3(.017,.02,.055) + vec3(.16,.18,.25) * pulse((a-.76)*9.);
    metal *= 1. - .8 * line(seam,.08,py);
    if (kind == ${BRACE}.) {
      float panel = line(repeatDist(s,1.85),.12,py);
      float led = line(u-.18,.14,px) * (1.-panel);
      return metal * (1.-.6*panel) + (vTint+.28) * led * powered;
    }
    float core = line(a,.28,px);
    float pin = line(a-.9,.049,px);
    float led = line(a-.59,.115,px) * strobe;
    vec3 light = vTint * (core + .36 * pulse(a * 2.95) + .69*pin + led);
    vec3 chrome = (.33*core + .6*led + .24*pin) * vec3(.78,.93,1.);
    return mix(metal + light*powered + chrome, vTint+.17, smoothstep(80.,290.,dist));
  }

  void main() {
    float dist = length(vWorld-cameraPosition);
    float kind = floor(vMark.x + .5);
    vec3 rgb = kind < ${RAIL}.
      ? surface(dist, vRoad.x, vRoad.y, vRoad.z, kind)
      : trim(dist, vRoad.x, vRoad.y, kind);
    rgb = mix(rgb, vec3(.006,.005,.033), smoothstep(750.,2220.,dist));
    gl_FragColor = vec4(rgb,1.);
    #include <colorspace_fragment>
  }`;

const glowFragment = /* glsl */ `
  varying vec3 vWorld;
  varying vec4 vRoad;
  varying vec3 vTint;
  uniform float beat;
  void main() {
    float a = max(0., 1. - abs(vRoad.x));
    float f = 1. - smoothstep(68., 540., distance(cameraPosition,vWorld));
    gl_FragColor = vec4(vTint, a*a*a*f*(.31+.075*beat));
    #include <colorspace_fragment>
  }`;

// Indexed sweeps share a single shader and draw call per visible chunk. Inputs
// are world coordinates from the same moving frame used by the simulation.
class Batch {
  pos = [];
  road = [];
  mark = [];
  tint = [];
  indices = [];

  vertex(p, color, x, s, half, tube, kind, offset = 0, padWidth = 0) {
    this.pos.push(p.x, p.y, p.z);
    this.road.push(x, s, half, tube);
    this.mark.push(kind, offset, padWidth);
    this.tint.push(color.r, color.g, color.b);
  }

  join(count) {
    const start = this.pos.length / 3 - count * 2;
    for (let j = 0; j < count - 1; j++) {
      const i = start + j;
      this.indices.push(i, i + 1, i + count, i + 1, i + count + 1, i + count);
    }
  }

  mesh(material) {
    if (!this.indices.length) return null;
    const geometry = new THREE.BufferGeometry();
    for (const [name, data, size] of [
      ['position', this.pos, 3], ['road', this.road, 4], ['marking', this.mark, 3], ['tint', this.tint, 3],
    ]) geometry.setAttribute(name, new THREE.Float32BufferAttribute(data, size));
    geometry.setIndex(this.indices);
    geometry.computeBoundingSphere();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.matrixAutoUpdate = false;
    return mesh;
  }
}

function point(frame, x, y = 0) {
  return frame.p.clone().addScaledVector(frame.right, x).addScaledVector(frame.up, y);
}

function deck(batch, frame, color, s, tube, kind, offset, padWidth, connect, distant) {
  const w = frame.width * .5;
  const sides = tube ? (distant ? 12 : 48) : 1;
  for (let j = 0; j <= sides; j++) {
    const u = j / sides * 2 - 1;
    const a = u * Math.PI;
    const p = tube ? point(frame, w * Math.sin(a), w * (1 - Math.cos(a))) : point(frame, u * w);
    batch.vertex(p, color, tube ? w * a : w * u, s, w, +tube, kind, offset, padWidth);
  }
  if (connect) batch.join(sides + 1);
}

// Symmetric in cross-section: the pink shortcut exits onto the underside.
// The low bevel leaves a clear drop at the edge instead of suggesting a wall.
const profile = [[-.54,0],[-.34,.19],[.34,.19],[.54,0],[.34,-.19],[-.34,-.19],[-.54,0]];
function rail(batch, halo, rows, color, sign) {
  for (let i = 0; i < rows.length; i++) {
    const { frame, s } = rows[i];
    const x = frame.width * .5 + .54;
    for (const [r, h] of profile) {
      batch.vertex(point(frame, sign*(x+r), h), color, r/.37, s, 0, 0, RAIL);
    }
    for (const y of [-1,1]) halo.vertex(point(frame, sign*x, y*1.36), color, y, s, 0, 0, RAIL);
    if (i) {
      batch.join(profile.length);
      halo.join(2);
    }
  }
}

function arc(batch, halo, frame, color, radius, cx, cy, start, end, thickness, kind) {
  const segments = Math.ceil((end-start)*10);
  for (let i = 0; i <= segments; i++) {
    const angle = THREE.MathUtils.lerp(start, end, i/segments);
    const dx = Math.sin(angle), dy = Math.cos(angle);
    const arc = radius * angle;
    const vertex = (target, offset, depth, coord) => {
      const p = point(frame, cx + dx*(radius+offset), cy + dy*(radius+offset));
      p.addScaledVector(frame.forward, depth);
      target.vertex(p, color, coord, arc, 0, 0, kind);
    };
    for (const [r,h] of profile) vertex(batch, r*thickness*2, h*thickness*5, r/.37);
    if (halo) for (const dir of [-1,1]) vertex(halo, dir*thickness*4.5, 0, dir);
    if (i) {
      batch.join(profile.length);
      if (halo) halo.join(2);
    }
  }
}

function portal(batch, halo, frame, color, radius, cx, cy, full, thickness = .5) {
  const start = full ? 0 : -Math.PI*.5;
  const end = full ? 2*Math.PI : Math.PI*.5;
  arc(batch, halo, frame, color, radius, cx, cy, start, end, thickness, PORTAL);
  if (thickness < .24) return;
  const step = Math.PI/4;
  for (let a = start; a < end-.01; a += step) {
    arc(batch, null, frame, color, radius + thickness*1.98, cx, cy,
      a + step*.085, a + step*.915, thickness*.86, BRACE);
  }
}

// Low, swept beacons provide peripheral speed cues without crossing the road.
function beacon(batch, halo, frame, color, sign) {
  const sections = [[-.65, 0, 1.15], [.2, .75, .99], [3.8, 1.7, .66], [4.1, 1.76, .42]];
  for (const [i, [y, dx, width]] of sections.entries()) {
    const vertex = (target, r, h, u) => {
      const p = point(frame, sign*(frame.width*.5 + .85 + dx + r), y);
      p.addScaledVector(frame.forward, h + y*.73);
      target.vertex(p, color, u, y, 0, 0, PORTAL);
    };
    for (const [r,h] of profile) vertex(batch, r*width, h*1.95, r/.37);
    for (const dir of [-1,1]) vertex(halo, dir*1.5, 0, dir);
    if (i) {
      batch.join(profile.length);
      halo.join(2);
    }
  }
}

function buildChunk(course, courses, start, end, color, distant) {
  const batch = new Batch(), halo = new Batch();
  const gate = course.gate;
  const shortcut = course === courses[3] || course === courses[4];
  const nearPortal = s => course.portals?.some(value => Math.abs(value-s) < 110);
  const finish = course.length;
  const cuts = new Set([start,end]);
  const cut = s => { if (s > start && s < end) cuts.add(s); };
  for (const [a,b] of [...course.tunnels, ...course.boosts, ...course.gaps]) {
    cut(a);
    cut(b);
  }
  for (const [a] of course.gaps) cut(a-15);
  for (const [,b] of course.tunnels) {
    cut(b-305);
    cut(b-132);
  }
  if (gate) {
    cut(gate.s-72);
    cut(gate.s);
  }
  for (const s of [20, finish-20, finish-4.8, finish-1.6]) cut(s);
  const breaks = [...cuts].sort((a,b) => a-b);
  for (let i = 1; i < breaks.length; i++) {
    const a = breaks[i-1], b = breaks[i];
    const mid = (a+b)*.5;
    const inside = ([lo,hi]) => mid >= lo && mid < hi;
    if (course.gaps.some(inside)) continue;
    const tunnel = course.tunnels.find(inside);
    const tube = !!tunnel;
    const boost = course.boosts.find(inside);
    let kind = ROAD;
    if (tube && mid >= tunnel[1]-305 && mid < tunnel[1]-132) kind = EXIT;
    if (boost) kind = BOOST;
    if (course.gaps.some(([lo]) => mid >= lo-15 && mid < lo)) kind = JUMP;
    if (gate && mid >= gate.s-72 && mid < gate.s) kind = gate.index === 3 ? NEEDLE : FLIP;
    if (!shortcut && mid >= finish-4.8 && mid < finish-1.6) kind = STRIPE;
    const offset = kind === NEEDLE || kind === FLIP ? gate.x : (boost?.[2] ?? 0);
    const padWidth = tube ? course.width*Math.PI*.5 : (boost?.[3] ?? course.width*.5);
    const steps = Math.ceil((b-a) / (distant ? 11 : tube || shortcut ? 3 : 4.5));
    const rows = [];
    for (let j = 0; j <= steps; j++) {
      const s = THREE.MathUtils.lerp(a, b, j / steps);
      const frame = sample(course, s);
      // Hide the UV wrap below the chequered line of the closed circuit.
      const uv = !shortcut && mid >= finish-4.8 ? s - finish : s;
      rows.push({s: uv, frame});
      deck(batch, frame, color, uv, tube, kind, offset, padWidth, j > 0, distant);
    }
    if (!distant && !tube && (!shortcut || (mid > 20 && mid < finish-20))) {
      rail(batch, halo, rows, color, 1);
      rail(batch, halo, rows, color, -1);
    }
  }
  if (distant) return [batch];

  const within = s => s >= start && s < end;
  for (let s = 28; s < end; s += 68) {
    if (!within(s) || nearPortal(s)) continue;
    const frame = sample(course, s);
    if (frame.gap || frame.tunnel || (shortcut && s > finish-35)) continue;
    beacon(batch, halo, frame, color, -1);
    beacon(batch, halo, frame, color, 1);
  }
  // Sparse split arches at the sides of long runs keep the sky unobstructed.
  for (let s = 255; s < end; s += 354) {
    if (!within(s) || nearPortal(s) || course.checkpoints.some(cp => Math.abs(cp-s) < 70)) continue;
    const frame = sample(course, s);
    if (frame.gap || frame.tunnel || (gate && Math.abs(gate.s-s) < 85)) continue;
    if (shortcut && s > finish-100) continue;
    const radius = frame.width * .5 + 2.8;
    for (const a of [-1.57, .81]) {
      arc(batch, null, frame, color, radius, 0, 0, a, a+.76, .64, BRACE);
      arc(batch, halo, frame, color, radius-.93, 0, 0, a, a+.76, .18, PORTAL);
    }
  }
  if (gate && within(gate.s)) {
    const frame = sample(course, gate.s);
    portal(batch, halo, frame, new THREE.Color(courses[gate.index].color),
      gate.radius+.28, gate.x, gate.height, true, .27);
  }
  for (const [a,b] of course.tunnels) {
    for (const s of [a,b]) {
      if (!within(s)) continue;
      const frame = sample(course,s), r = frame.width * .5;
      portal(batch, halo, frame, color, r+.4, 0, r, true, .39);
    }
  }
  if (!shortcut) {
    for (const s of [76, ...course.checkpoints.filter(s => s > 120 && s < finish-45), finish-32]) {
      if (!within(s) || nearPortal(s)) continue;
      const frame = sample(course,s);
      if (frame.gap || frame.tunnel) continue;
      const r = frame.width*.5 + 2.3;
      portal(batch, halo, frame, color, r, 0, 0, false, .65);
      portal(batch, halo, sample(course,s+1.6), color, r, 0, 0, false, .19);
    }
  }
  return [batch,halo];
}

export function createTrack(scene, courses) {
  const uniforms = {
    ball: { value: new THREE.Vector3() }, seconds: { value: 0 }, beat: { value: 0 },
    needleColor: { value: new THREE.Color(courses[3].color) },
    flipColor: { value: new THREE.Color(courses[4].color) },
  };
  const shared = { uniforms, vertexShader, side: THREE.DoubleSide, toneMapped: false };
  const material = new THREE.ShaderMaterial({ ...shared, fragmentShader });
  const glow = new THREE.ShaderMaterial({
    ...shared, fragmentShader: glowFragment, transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending, forceSinglePass: true,
  });
  const group = new THREE.Group();
  group.name = 'Race surfaces';
  const chunks = [];
  let portals;
  function build(course) {
    const prisma = course.id === 'prisma';
    const cuts = [0, ...(course.portals || []), course.length];
    for (let start = 540; start < course.length; start += 540) cuts.push(start);
    cuts.sort((a,b) => a-b);
    for (let i=1;i<cuts.length;i++) {
      const start = cuts[i-1], end = cuts[i];
      const color = new THREE.Color(prisma ? dimensionColors[dimensionAt(course, start)] : course.color);
      const [surface, halo] = buildChunk(course, courses, start, end, color, false);
      const deck = surface.mesh(material);
      if (!deck) continue;
      const [coarse] = buildChunk(course, courses, start, end, color, true);
      const far = coarse.mesh(material);
      const light = halo.mesh(glow);
      far.visible = false;
      group.add(deck, far);
      if (light) group.add(light);
      chunks.push({ deck, far, light, prisma });
    }
  }
  for (const course of courses) if (course.id !== 'prisma') build(course);
  scene.add(group);

  // CubeCamera renders six views. Retain the nearest rails and use the
  // coarser roadway for outer reflections without rebuilding any geometry.
  function setProbe(probe) {
    const detail = probe ? 58 : 335;
    const reach = probe ? 500 : 2300;
    for (const chunk of chunks) {
      const { deck, far, light, dist } = chunk;
      deck.visible = dist < detail;
      far.visible = !deck.visible && dist < reach;
      if (light) light.visible = !probe && deck.visible;
    }
  }

  return {
    setProbe,
    update(state, time, beat = 0, calm = false) {
      const course = courses[state.index];
      const prisma = course?.id === 'prisma';
      if (prisma && !portals) {
        build(course);
        portals = createPortals(scene,course);
      }
      if (prisma) portals.update(state,time,beat,calm);
      else portals?.hide();
      uniforms.ball.value.copy(state.pos);
      uniforms.seconds.value = time;
      uniforms.beat.value = beat;
      for (const chunk of chunks) {
        const bounds = chunk.deck.geometry.boundingSphere;
        chunk.dist = prisma === chunk.prisma ? bounds.center.distanceTo(state.pos) - bounds.radius : Infinity;
      }
      setProbe(false);
    },
    dispose() {
      portals?.dispose();
      scene.remove(group);
      for (const mesh of group.children) mesh.geometry.dispose();
      material.dispose();
      glow.dispose();
    },
  };
}
