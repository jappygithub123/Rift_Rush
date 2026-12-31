import { Matrix4, Quaternion, Vector3 } from 'three'

// Ghost v2, little endian, 30 bytes per frame
// 0 u32 milliseconds (top bit marks a discontinuity), 4 xyz f32,
// 16 unit quaternion snorm8, 20 progress unorm16, 22 route distance f32,
// 26 speed u16 in cm/s, 28 boost unorm8, 29 course index + contact/boost bits.
const VERSION = 2
const HZ = 12
const STRIDE = 30
const MAX_BYTES = STRIDE * HZ * 60 * 30
const CUT = 0x80000000
const ROUTE = 0x3f
const GROUNDED = 0x40
const BOOSTING = 0x80
const decoded = new WeakMap()

export function createRecorder() {
  const basis = new Matrix4()
  const back = new Vector3()
  const side = new Vector3()
  const rotation = new Quaternion()
  const frame = new Uint8Array(STRIDE)
  const view = new DataView(frame.buffer)
  let samples = ''
  let next = 0
  let respawns = 0
  let grounded, index, boosting
  let lastMs = -1

  function record(state) {
    const ms = Math.round(state.time * 1000)
    const cut = state.respawns !== respawns
    if (ms <= lastMs || samples.length >= MAX_BYTES) return
    // Keep launch, touchdown and shortcut boundaries between regular samples.
    // Sample rapid boost taps at the normal cadence if extra frames would
    // exceed the replay budget. Reserve space for track and contact changes.
    const extraFrames = samples.length / STRIDE - state.time * HZ
    const boostChanged = state.boosting !== boosting && extraFrames < 100
    const transition = state.grounded !== grounded || state.index !== index || boostChanged
    if (!cut && !transition && !state.finished && (state.time < next || extraFrames > 180)) return
    next = state.time + 1 / HZ - 1e-8
    respawns = state.respawns
    grounded = state.grounded
    boosting = state.boosting
    index = state.index
    lastMs = ms
    back.copy(state.forward).negate()
    side.crossVectors(state.up, back).normalize()
    rotation.setFromRotationMatrix(basis.makeBasis(side, state.up, back)).normalize()

    view.setUint32(0, cut ? ms | CUT : ms, true)
    view.setFloat32(4, state.pos.x, true)
    view.setFloat32(8, state.pos.y, true)
    view.setFloat32(12, state.pos.z, true)
    view.setInt8(16, Math.round(rotation.x * 127))
    view.setInt8(17, Math.round(rotation.y * 127))
    view.setInt8(18, Math.round(rotation.z * 127))
    view.setInt8(19, Math.round(rotation.w * 127))
    view.setUint16(20, Math.round(Math.max(0, Math.min(1, state.progress)) * 65535), true)
    view.setFloat32(22, state.s, true)
    view.setUint16(26, Math.round(state.speed * 100), true)
    view.setUint8(28, Math.round(Math.max(0, Math.min(1, state.boost)) * 255))
    view.setUint8(29, index | (grounded ? GROUNDED : 0) | (boosting ? BOOSTING : 0))
    samples += String.fromCharCode(...frame)
  }

  return {
    record,
    finish: () => samples && samples.length < MAX_BYTES ? { v: VERSION, frames: btoa(samples) } : null,
  }
}

function decode(data) {
  if (data?.v !== VERSION || typeof data.frames !== 'string' || !data.frames.length ||
      data.frames.length > MAX_BYTES * 4 / 3) return null
  if (decoded.has(data)) return decoded.get(data)
  let view = null
  try {
    const bytes = Uint8Array.from(atob(data.frames), c => c.charCodeAt(0))
    if (bytes.length && bytes.length % STRIDE === 0) {
      view = new DataView(bytes.buffer)
      let previous = -1
      for (let i = 0; i < bytes.length; i += STRIDE) {
        const time = view.getUint32(i, true) & ~CUT
        if (time <= previous || !Number.isFinite(view.getFloat32(i + 22, true)) ||
            (view.getUint8(i + 29) & ROUTE) > 5 || !Number.isFinite(
          view.getFloat32(i + 4, true) + view.getFloat32(i + 8, true) + view.getFloat32(i + 12, true)
        )) {
          view = null
          break
        }
        previous = time
      }
    }
  } catch { /* Corrupted saves must not break the next race. */ }
  decoded.set(data, view)
  return view
}

function position(view, base) {
  return new Vector3(view.getFloat32(base + 4, true), view.getFloat32(base + 8, true),
    view.getFloat32(base + 12, true))
}

function orientation(view, base) {
  return new Quaternion(view.getInt8(base + 16), view.getInt8(base + 17),
    view.getInt8(base + 18), view.getInt8(base + 19)).normalize()
}

export function sampleGhost(data, time) {
  const view = decode(data)
  if (!view || !Number.isFinite(time) || time < 0) return null
  // Search actual sample times so dropped frames and replay seeking are harmless.
  const ms = Math.round(time * 1000)
  const at = i => view.getUint32(i * STRIDE, true) & ~CUT
  let lo = 0
  let hi = view.byteLength / STRIDE - 1
  if (ms > at(hi)) return null
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1
    if (at(mid) <= ms) lo = mid
    else hi = mid
  }
  const a = lo * STRIDE
  const b = hi * STRIDE
  const cut = view.getUint32(b, true) & CUT
  const mix = ms >= at(hi) ? 1 : cut || ms <= at(lo) ? 0 : (ms - at(lo)) / (at(hi) - at(lo))
  const rotation = orientation(view, a).slerp(orientation(view, b), mix)
  const flagsA = view.getUint8(a + 29)
  const flagsB = view.getUint8(b + 29)
  const flags = mix === 1 ? flagsB : flagsA
  const speedA = view.getUint16(a + 26, true) / 100
  const speedB = view.getUint16(b + 26, true) / 100
  const sA = view.getFloat32(a + 22, true)
  const sB = view.getFloat32(b + 22, true)
  // Distances on two different splines are unrelated. Stay on the entry
  // spline up to the exact gate time, then take the new distance directly.
  const crossing = (flagsA & ROUTE) !== (flagsB & ROUTE) && mix > 0 && mix < 1
  return {
    index: flags & ROUTE,
    grounded: !!(flags & GROUNDED),
    boosting: !!(flags & BOOSTING),
    speed: speedA * (1 - mix) + speedB * mix,
    boost: (view.getUint8(a + 28) * (1 - mix) + view.getUint8(b + 28) * mix) / 255,
    s: crossing ? sA + speedA * (ms - at(lo)) / 1000 : sA * (1 - mix) + sB * mix,
    pos: position(view, a).lerp(position(view, b), mix),
    up: new Vector3(0, 1, 0).applyQuaternion(rotation),
    forward: new Vector3(0, 0, -1).applyQuaternion(rotation),
    progress: (view.getUint16(a + 20, true) * (1 - mix) + view.getUint16(b + 20, true) * mix) / 65535,
  }
}

// IDs 3 and 4 are connectors. Their times belong to the starting course.
const targets = {
  0: [96, 108, 130],
  1: [117, 127, 148],
  2: [100, 113, 140],
  5: [126, 136, 153],
}

export function medalTimes(index) {
  const [gold, silver, bronze] = targets[index]
  return { gold, silver, bronze }
}

function medalFor(index, time) {
  const { gold, silver, bronze } = medalTimes(index)
  return time <= gold ? 'Gold' : time <= silver ? 'Silber' : time <= bronze ? 'Bronze' : ''
}

const records = new Map()
const key = index => `rift-rush.eclipse.v${VERSION}.run.${index}`

export function getRecord(index) {
  if (records.has(index)) return records.get(index)
  try {
    const item = JSON.parse(localStorage.getItem(key(index)))
    if (!Number.isFinite(item?.best) || item.best <= 0) return null
    const entry = {
      best: item.best,
      medal: medalFor(index, item.best),
      data: decode(item.data) ? item.data : null,
      score: Number.isFinite(item.score) ? item.score : 0,
      persistent: true,
    }
    records.set(index, entry)
    return entry
  } catch {
    return null
  }
}

export function saveRun(index, time, score, data) {
  if (!Number.isFinite(time) || time <= 0) throw new RangeError('Ungültige Rennzeit')
  const previous = getRecord(index)
  const isBest = !previous || time < previous.best
  const best = isBest ? time : previous.best
  const entry = {
    best,
    medal: medalFor(index, best),
    data: isBest ? data : previous.data,
    score: Math.max(previous?.score || 0, Number.isFinite(score) ? score : 0),
    persistent: true,
  }
  try {
    localStorage.setItem(key(index), JSON.stringify(entry))
  } catch {
    entry.persistent = false
  }
  records.set(index, entry)
  return { ...entry, medal: medalFor(index, time), isBest }
}
