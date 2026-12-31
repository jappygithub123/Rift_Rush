// Eclipse runs in metres, seconds and radians. All geometry, AI and contacts
// read the same distance-indexed spline. Positive x is to the driver's right.
import { CatmullRomCurve3, Vector3 } from 'three'

const PI = Math.PI
const TAU = 2 * PI
const Y = new Vector3(0, 1, 0)
const clamp = (x, a, b) => Math.max(a, Math.min(b, x))
const lerp = (a, b, t) => a + (b - a) * t
function smooth(x) {
  const t = clamp(x, 0, 1)
  return t * t * (3 - 2 * t)
}
const inside = (ranges, s) => ranges.some(([a, b]) => a <= s && s < b)
const polar = (sector, radius, elevation) => {
  const a = sector * TAU / 40
  return new Vector3(radius * Math.cos(a) - 1080, elevation, -radius * Math.sin(a))
}

// A sector is an authoring landmark, never a unit of time. Nonuniform
// curves are resampled by arclength so a steep dive doesn't slow the rider.
const orbit = [
  [1080,0],[1080,0],[1060,25],[1050,46],[1020,20],[1010,0],[1055,-18],[1130,10],
  [1270,82],[1470,132],[1590,116],[1490,78],[1220,12],[1030,-22],[1000,2],[1020,78],
  [1100,115],[1150,80],[1100,35],[1010,16],[920,30],[895,74],[960,92],[1075,40],
  [1130,-12],[1130,-38],[1090,-25],[1060,21],[1000,53],[976,41],[1000,26],[1050,25],
  [1150,18],[1250,15],[1250,46],[1170,63],[1075,35],[1020,4],[1010,-17],[1080,0],
]
const helix = [
  [995,46],[970,64],[975,40],[1030,-15],[1090,-70],[1120,-45],[1100,0],[1030,70],
  [985,142],[1000,184],[1090,122],[1170,50],[1180,-24],[1120,0],[1130,0],[1150,0],
  [1100,0],[1030,0],[990,65],[980,140],[1010,172],[1100,136],[1200,66],[1180,-8],
  [1070,-75],[930,-115],[860,-58],[860,40],[943,116],[1095,165],[1180,122],[1170,84],
  [1100,39],[1020,-10],[1010,-72],[1050,-105],[1130,-42],[1140,24],[1090,65],[1030,55],
]
const dive = [
  [1180,-38],[1200,-52],[1180,-130],[1140,-295],[1100,-405],[1010,-427],[894,-346],[820,-183],
  [820,-38],[863,44],[945,15],[976,-100],[966,-210],[932,-249],[920,-270],[901,-289],
  [925,-271],[1002,-130],[1100,112],[1150,191],[1200,151],[1180,10],[1090,-219],[1040,-323],
  [1070,-293],[1150,-179],[1240,-191],[1370,-324],[1470,-425],[1440,-498],[1310,-458],[1160,-326],
  [1060,-174],[1010,-141],[963,-179],[947,-240],[965,-209],[1030,-70],[1120,23],[1160,0],
]

function knots(profile) {
  const points = [], markers = []
  profile.forEach(([radius, elevation], i) => {
    markers.push(points.length)
    if (profile === helix && i === 14) {
      // The loops drift sideways so successive passes have clear headroom.
      const centre = polar(i, radius, elevation)
      const radial = new Vector3(Math.cos(i * TAU / 40), 0, -Math.sin(i * TAU / 40))
      const tangent = new Vector3().crossVectors(Y, radial)
      for (let k = 0; k <= 32; k++) {
        const a = k * TAU / 16
        points.push(centre.clone().addScaledVector(tangent, Math.sin(a) * 86)
          .addScaledVector(Y, (1 - Math.cos(a)) * 86)
          .addScaledVector(radial, (k - 16) * 3.8))
      }
    } else points.push(polar(i, radius, elevation))
  })
  markers.push(points.length)
  return { points, markers }
}

function build(id, name, color, width, path, layout) {
  const { points, markers } = path
  const curve = new CatmullRomCurve3(points, !!markers, 'centripetal')
  curve.arcLengthDivisions = 80 * (markers ? points.length : points.length - 1)
  const arcs = curve.getLengths()
  const length = arcs.at(-1)
  function distance(sector) {
    const n = Math.floor(sector)
    const s = arcs[markers[n] * 80]
    return n === sector ? s : lerp(s, arcs[markers[n + 1] * 80], sector - n)
  }
  const spans = ranges => ranges.map(([a, b]) => [distance(a), distance(b)])
  const course = {
    id, name, color, width, length,
    checkpoints: markers ? (id === 'dive' ? [5.4,9.6,15,20,24.5,30,35] : [5,10,15,20,25,30,35]).map(distance) : [],
    gaps: markers ? spans(layout.gaps) : layout.gaps,
    tunnels: markers ? spans(layout.tunnels) : [],
    boosts: markers ? spans(layout.boosts) : layout.boosts,
  }
  // Pad format is [start, end, lateral centre, half width]. Keep the
  // launch straight and the tubes forgiving, then alternate racing lines.
  let lane = -1
  course.boosts = course.boosts.map(([start, end], i) => {
    if (!markers || i === 0 || inside(course.tunnels, start)) return [start, end, 0, width / 2]
    const x = width * .26 * lane
    lane *= -1
    return [start, end, x, 3.35]
  })
  const twists = (layout.twists || []).map(([start, end, angle]) =>
    [markers ? distance(start) : start, markers ? distance(end) : end, angle])
  const count = Math.ceil(length / 1.6)
  const frames = []
  // Resolve a stable lateral axis even when climbing vertically or inverted.
  const loopAxis = new Vector3(Math.cos(14 * TAU / 40), 0, -Math.sin(14 * TAU / 40))
  for (let i = 0; i <= count; i++) {
    const u = i / count, s = length * u, t = curve.getUtoTmapping(u)
    const p = curve.getPoint(t)
    const f = curve.getTangent(t)
    const r = new Vector3().crossVectors(f, Y).normalize()
    if (id === 'helix' && s > distance(13) && s < distance(15)) {
      const weight = smooth((s - distance(13)) / 120) * smooth((distance(15) - s) / 120)
      r.lerp(loopAxis, weight).projectOnPlane(f).normalize()
    }
    const bend = curve.getTangentAt(Math.min(1, u + 20 / length)).dot(r)
    let roll = clamp(bend * 5, -.43, .43)
    if (id === 'helix') roll *= 1 - smooth((s - distance(12)) / 150) * smooth((distance(16) - s) / 150)
    if (markers) roll *= smooth(s / 80) * smooth((length - s) / 80)
    if (!markers) {
      const start = smooth(s / 60), end = smooth((length - s) / 60)
      roll = roll * smooth(s / 150) * smooth((length - s) / 150) + layout.startBank * (1 - start) + layout.endBank * (1 - end)
    }
    for (const [a, b, angle] of twists) roll += angle * smooth((s - a) / (b - a))
    frames.push({ p, f, r: r.applyAxisAngle(f, roll) })
  }
  if (markers) {
    // Smooth the entry/exit of the home straight across the circuit seam.
    const tangent = frames[0].f.clone().add(frames.at(-1).f).normalize()
    if (id === 'orbit') tangent.set(0, 0, -1)
    for (const i of [0, count]) {
      frames[i].f.copy(tangent)
      frames[i].r.crossVectors(tangent, Y).normalize()
    }
  }
  course.frame = s => {
    const q = clamp(s / length, 0, 1) * count
    const i = Math.min(count - 1, Math.floor(q)), t = q - i
    const a = frames[i], b = frames[i + 1]
    const forward = a.f.clone().lerp(b.f, t).normalize()
    const right = a.r.clone().lerp(b.r, t).projectOnPlane(forward).normalize()
    const up = new Vector3().crossVectors(right, forward)
    const p = a.p.clone().lerp(b.p, t).addScaledVector(forward, s - clamp(s, 0, length))
    return { p, forward, right, up, width, gap: inside(course.gaps, s),
      tunnel: inside(course.tunnels, s), boost: inside(course.boosts, s) }
  }
  // The flying centreline crosses the empty span along the chord. The
  // vertical impulse and the player's transverse motion are integrated below.
  course.flights = course.gaps.map(([start, end]) => ({
    start, end, a: course.frame(start).p, b: course.frame(end).p,
  }))
  if (layout.gate) course.gate = { ...layout.gate, s: distance(layout.gate.sector), height: 4.65, radius: 2.8 }
  if (layout.exit) course.rejoin = distance(layout.exit)
  return course
}

export const sample = (course, s) => course.frame(s)
export const courses = [
  build('orbit', 'Orbit', 0x28ebff, 22, knots(orbit), {
    gaps: [[4.1,4.52],[11.3,11.97],[18.2,18.86],[23,23.57],[31.25,32],[36.2,36.69]],
    boosts: [[1.1,1.3],[6,6.17],[9.6,9.85],[16,16.28],[21.5,21.73],[27,27.23],[34.3,34.65],[38.3,38.56]],
    tunnels: [], gate: { index: 3, sector: 7, x: -6 }, exit: 31,
  }),
  build('helix', 'Helix', 0xb578ff, 23, knots(helix), {
    gaps: [[10.8,11.31],[16,16.52],[27.2,27.74],[38,38.57]],
    boosts: [[1.6,1.8],[5.3,5.48],[9.7,9.9],[12.4,12.67],[17.4,17.64],[21.4,21.65],[28.5,28.73],[33,33.32],[37,37.18]],
    tunnels: [[2.3,9],[18,25],[30,36.5]], twists: [[3,8,2*TAU],[19,24,-2*TAU],[25.5,27,TAU],[31,36,TAU]],
  }),
  build('dive', 'Dive', 0xff863b, 18, knots(dive), {
    gaps: [[2,3.06],[3.6,3.98],[4.4,4.87],[10,10.87],[11.3,11.82],[15.75,16.4],[20.7,21.58],[22,22.64],
      [26.2,26.83],[27.5,28.05],[28.6,29.15],[34,34.45],[35.1,35.63],[38.45,39.12]],
    boosts: [[.8,1.03],[6.3,6.52],[9,9.25],[13.7,14],[18.5,18.8],[24.1,24.31],[30.4,30.75],[32.6,32.87],[37.4,37.66]],
    tunnels: [], gate: { index: 4, sector: 25, x: -5.3 }, exit: 13,
  }),
]

function link(id, name, color, from, to, upsideDown) {
  const entry = courses[from], target = courses[to]
  const gate = entry.gate
  const a = sample(entry, gate.s), b = sample(target, target.rejoin)
  const bank = f => Math.atan2(-f.right.y, f.up.y)
  const start = a.p.clone().addScaledVector(a.right, gate.x)
  const end = b.p.clone()
  const points = [start, start.clone().addScaledVector(a.forward, 45),
    start.clone().addScaledVector(a.forward, 220).addScaledVector(a.right, -135),
    end.clone().addScaledVector(b.forward, -240).addScaledVector(b.right, -150).addScaledVector(b.up, -48),
    end.clone().addScaledVector(b.forward, -45), end]
  const course = build(id, name, color, upsideDown ? 14 : 11, { points }, {
    startBank: bank(a), endBank: bank(b), gaps: [[0, upsideDown ? 155 : 110]],
    twists: upsideDown ? [[0,155,PI]] : [], boosts: [[220,265],[485,532]],
  })
  return Object.assign(course, { from, to, upsideDown })
}
courses.push(link('needle', 'Nadelöhr', 0xc3ff47, 0, 2, false))
courses.push(link('flip', 'Flip', 0xff47cf, 2, 0, true))

const RADIUS = 1
const GRAVITY = 32
const JUMP_SPEED = 15.5
const deltaAngle = a => Math.atan2(Math.sin(a), Math.cos(a))
const crossed = (start, end, s) => start < s && end >= s

function progressOf(index, distance) {
  const c = courses[index]
  if (c.from === undefined) return distance / c.length
  const a = courses[c.from], b = courses[c.to]
  return lerp(a.gate.s / a.length, b.rejoin / b.length, distance / c.length)
}

// Fixed 120 Hz simulation. The longitudinal coordinate is arclength, not
// animation time. Steering conserves transverse momentum, including in flight.
export function createRace(index = 0, mode = 'time') {
  const zen = mode === 'zen'
  const state = {
    index, s: 0, progress: 0, speed: 0, boost: 1, boosting: false, pos: new Vector3(),
    forward: new Vector3(), up: new Vector3(), right: new Vector3(),
    grounded: true, tunnel: false, time: 0, combo: 1, score: 0, checkpoint: 0,
    splits: [], respawns: 0, finished: false, event: '', eventType: '', eventId: 0,
    x: 0, height: 0, angle: 0, inverted: false, shortcuts: [], lateralSpeed: 0,
  }
  let frame, vy, gravity, falling, wallTime, wallDirection, jumpHeld, padTime, lastPad, nearReady
  let safe, rampFlight, nextNear
  function notify(type, text, points = 0) {
    state.eventType = type
    state.event = text
    state.eventId++
    state.score += points * state.combo
    if (points > 0) state.combo = Math.min(9, state.combo + 1)
  }

  function pose() {
    const { p, up, forward, right, width, tunnel } = frame
    state.tunnel = tunnel
    state.forward.copy(forward)
    state.pos.copy(p)
    if (frame.gap) {
      const span = courses[state.index].flights.find(({start, end}) => state.s >= start && state.s < end)
      state.pos.lerpVectors(span.a, span.b, (state.s - span.start) / (span.end - span.start))
    }
    if (tunnel) {
      // Sweeping across the diameter brings the rider onto the opposite
      // wall. Roll the camera smoothly even as the centreline is crossed.
      const turn = wallTime > 0 ? smooth(wallTime / .94) : 0
      const angle = state.angle + wallDirection * PI * turn
      state.up.copy(up).applyAxisAngle(forward, -angle)
      state.right.copy(right).applyAxisAngle(forward, -angle)
      const radial = (width / 2 - RADIUS) * Math.cos(turn * PI)
      state.pos.addScaledVector(up, width / 2 - Math.cos(state.angle) * radial)
        .addScaledVector(right, Math.sin(state.angle) * radial)
    } else {
      const sign = state.inverted ? -1 : 1
      state.up.copy(up).multiplyScalar(sign)
      state.right.copy(right).multiplyScalar(sign)
      state.pos.addScaledVector(state.right, state.x).addScaledVector(state.up, RADIUS + state.height)
    }
    state.progress = clamp(progressOf(state.index, state.s), 0, 1)
  }

  function save() {
    safe = { index: state.index, s: state.s, inverted: state.inverted, shortcuts: state.shortcuts.slice(),
      score: state.score, nextNear }
  }
  function place(i, s, inverted = false) {
    state.index = i
    state.s = clamp(s, 0, courses[i].length)
    state.inverted = inverted
    state.speed = state.s === 0 ? 0 : 56
    state.angle = state.x = state.lateralSpeed = state.height = 0
    state.grounded = true
    state.finished = state.boosting = false
    vy = padTime = wallTime = falling = 0
    wallDirection = 1
    jumpHeld = false
    lastPad = null
    nearReady = true
    nextNear = 0
    rampFlight = false
    gravity = GRAVITY
    frame = sample(courses[i], state.s)
    if (frame.gap) launch(courses[i].gaps.find(([a, b]) => a <= state.s && state.s < b)[1] - state.s)
    pose()
  }
  function teleport(i, s = 0) {
    place(i, s)
    state.splits.length = state.shortcuts.length = 0
    state.checkpoint = 0
    save()
  }
  function respawn() {
    state.respawns++
    state.combo = 1
    state.shortcuts = safe.shortcuts.slice()
    place(safe.index, safe.s, safe.inverted)
    // Replaying the same ramp or gate after a fall cannot farm points.
    state.score = safe.score
    nextNear = safe.nextNear
    state.speed = 48
    notify('respawn', 'Zurück am Checkpoint')
  }
  // Automatic ramps set a take-off impulse sufficient to clear the far lip.
  // Subsequent boost can lengthen the flight. Air control still affects x.
  function launch(distance) {
    rampFlight = true
    state.speed = Math.max(58, state.speed)
    const duration = (distance + 19) / Math.min(state.speed, Math.max(70, state.speed - 9))
    gravity = Math.min(GRAVITY, 42 / duration)
    vy = .5 * gravity * duration - state.height / duration
    state.grounded = false
  }
  function land() {
    state.height = vy = wallTime = 0
    state.grounded = true
    gravity = GRAVITY
    // A flat-road hop or a tunnel wall change is a manoeuvre, not a
    // scored landing. Only an actual gap or shortcut can earn the bonus.
    const eligible = rampFlight
    rampFlight = false
    if (eligible && Math.abs(state.x) < 1.25 && Math.abs(state.lateralSpeed) < 4) {
      state.speed += 5.5
      state.boost = Math.min(1, state.boost + .13)
      notify('perfect', 'Perfekte Landung', 150)
    } else {
      if (eligible) state.combo = 1
      notify('land', 'Landung')
    }
  }

  function step(dt, input = {}) {
    if (state.finished) return
    const steer = clamp(input.steer || 0, -1, 1)
    const jump = input.jump && !jumpHeld
    jumpHeld = !!input.jump
    const c = courses[state.index], prev = state.s
    state.time += dt
    if (falling) {
      falling += dt
      state.height = -22 * falling * falling
      state.x += state.lateralSpeed * dt
      pose()
      if (falling >= .53) respawn()
      return
    }

    const active = !!input.boost && state.boost > (state.boosting ? 0 : .14)
    if (active && !state.boosting) notify('boost', 'Boost')
    state.boosting = active
    state.boost = clamp(state.boost + dt * (active ? -.32 : .058), 0, 1)
    const shortcut = c.from !== undefined
    const target = (c.id === 'needle' ? 113 : shortcut ? 89 : 64) + (active ? 25 : 0) + (padTime > 0 ? 16 : 0)
    padTime -= dt
    const traction = state.grounded ? 1 : .24
    const accel = (target - state.speed) * (target > state.speed ? 1.72 : .85) * traction
    state.speed = clamp(state.speed + dt * (accel - frame.forward.y * 13), 0, shortcut ? 130 : 106)
    const ds = state.speed * dt
    state.s = Math.min(prev + ds, c.length)
    const next = sample(c, state.s)
    const side = state.inverted ? -1 : 1
    // Transverse projection of the bend, minus magnetic grip compensation.
    const outward = -next.forward.dot(frame.right) * state.speed / dt * side
    // Weak magnetic alignment arrests cumulative outward drift on long
    // curves. It yields to steering and never corrects the airborne line.
    const alignment = c.id === 'orbit' ? .61 : .28
    const assist = state.grounded ? alignment * state.x * Math.max(0, 1 - Math.abs(steer) * 16) : 0
    const sideForce = frame.tunnel ? 0 : clamp(outward * .24, -10, 10) - assist
    const friction = state.grounded ? 6.8 : 3.2
    state.lateralSpeed += dt * ((steer * (frame.tunnel ? 125 : 94) + sideForce) * traction
      - state.lateralSpeed * friction)
    state.x += state.lateralSpeed * dt
    if (next.tunnel) {
      const end = c.tunnels.find(([a, b]) => a <= state.s && state.s < b)[1]
      const remaining = end - state.s
      if (!frame.tunnel) {
        state.angle = Math.asin(clamp(state.x / (c.width / 2 - RADIUS), -1, 1))
        state.grounded = true
        state.height = vy = 0
      }
      state.x = 0
      state.angle += state.lateralSpeed * dt / (c.width / 2 - RADIUS)
      if (jump && state.grounded && remaining > 240) {
        state.grounded = false
        wallDirection = steer < 0 ? -1 : 1
        wallTime = Number.EPSILON
        notify('jump', 'Wandwechsel')
      }
      if (wallTime) {
        wallTime += dt
        state.height = (c.width / 2 - RADIUS) * (1 - Math.abs(Math.cos(smooth(wallTime / .94) * PI)))
        if (wallTime >= .94) {
          state.angle += wallDirection * PI
          land()
        }
      }
      // The exit field is a funnel. Approaching at the right angle rewards
      // the driver, but a full ceiling ride never causes an abrupt flip.
      if (crossed(prev, state.s, end - 132) && Math.abs(deltaAngle(state.angle)) < .36) {
        state.speed += 7
        notify('perfect', 'Präziser Ausgang', 200)
      }
      if (remaining < 132) {
        state.angle -= deltaAngle(state.angle) * Math.min(1, 2 * ds / Math.max(ds, remaining + ds))
        state.lateralSpeed *= 1 - dt * 12 * (1 - remaining / 132)
      }
    } else {
      if (frame.tunnel) state.angle = state.lateralSpeed = state.x = 0
      const entry = c.tunnels.find(([a]) => a > state.s && a < state.s + 65)
      if (entry) state.x *= 1 - Math.min(1, 2 * ds / (entry[0] - state.s + ds))
      if (jump && state.grounded && !entry) {
        vy = JUMP_SPEED
        state.grounded = false
        notify('jump', 'Sprung')
      }
      for (const [a, b] of c.gaps) {
        if (crossed(prev, state.s, a)) {
          launch(b - a)
          notify('jump', 'Absprung')
        }
      }
      if (!state.grounded) {
        state.height += dt * (vy - gravity * dt * .5)
        vy -= gravity * dt
        if (state.height <= 0 && !next.gap && Math.abs(state.x) < c.width / 2) land()
      }
      const margin = c.width / 2 - Math.abs(state.x)
      if (zen && margin < 1) {
        state.x = Math.sign(state.x) * (c.width / 2 - 1)
        state.lateralSpeed = 0
      } else if (margin < 0 && (state.grounded || state.height <= 0)) {
        falling = dt
        state.grounded = false
        notify('fall', 'Abgestürzt')
      } else if (margin < 1 && nearReady && state.grounded && state.progress >= nextNear) {
        nearReady = false
        // At most one close call per 5% of the course, even when weaving.
        nextNear = state.progress + .05
        notify('near', 'Haarscharf', 75)
      } else if (margin > 3) nearReady = true
    }
    frame = next
    const pad = frame.boost && c.boosts.find(([a, b]) => a <= state.s && state.s < b)
    if (!falling && pad && lastPad !== pad && state.height < 1 &&
        Math.abs(side * state.x - pad[2]) <= pad[3]) {
      lastPad = pad
      padTime = 1.35
      state.speed += 10
      state.boost = Math.min(1, state.boost + .24)
      notify('pad', 'Beschleuniger', 25)
    }
    if (!falling && c.checkpoints.some(s => crossed(prev, state.s, s))) {
      save()
      state.checkpoint++
      state.splits.push(state.time)
      notify('checkpoint', 'Checkpoint ' + state.checkpoint)
    }
    const gate = c.gate
    if (gate && crossed(prev, state.s, gate.s) &&
        Math.hypot(state.x - gate.x, state.height + RADIUS - gate.height) < gate.radius - RADIUS) {
      const path = courses[gate.index]
      state.index = gate.index
      state.s -= gate.s
      state.x -= gate.x
      state.shortcuts.push(path.id)
      state.speed = Math.max(state.speed, 94)
      launch(path.gaps[0][1])
      frame = sample(path, state.s)
      notify('shortcut', path.name, 500)
    } else if (!falling && state.s >= c.length) {
      if (shortcut) {
        state.index = c.to
        state.s = courses[c.to].rejoin + (prev + ds - c.length)
        state.inverted = c.upsideDown
        frame = sample(courses[c.to], state.s)
        save()
      } else {
        state.finished = true
        notify('finish', 'Ziel', 1000)
      }
    }
    pose()
  }

  function bot(shortcuts = true) {
    const c = courses[state.index], gate = c.gate
    const approach = shortcuts && gate && gate.s > state.s && gate.s - state.s < 165
    const pad = c.boosts.find(([start, end]) => end > state.s && start - state.s < 114)
    const lane = pad ? pad[2] * (state.inverted ? -1 : 1) : 0
    const aim = approach ? gate.x : lane
    const error = state.tunnel ? -deltaAngle(state.angle) * 4 : aim - state.x
    return {
      steer: clamp(error * .46 - state.lateralSpeed * .052, -1, 1),
      jump: !!approach && gate.s - state.s < state.speed * .48,
      boost: state.boost > .83 || (state.boosting && state.boost > .04),
    }
  }
  teleport(index)
  return { state, step, bot, teleport }
}
