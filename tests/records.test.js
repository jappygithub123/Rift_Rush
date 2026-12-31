import assert from 'node:assert/strict'
import test from 'node:test'
import { Vector3 } from 'three'
import { createRace } from '../arcade/rift-rush/src/race.js'
import {
  createRecorder, getRecord, medalTimes, sampleGhost, saveRun,
} from '../arcade/rift-rush/src/records.js'

function frame(time, changes = {}) {
  return {
    pos: new Vector3(time * 80, -200, -2_150),
    forward: new Vector3(0, 0, -1),
    up: new Vector3(0, 1, 0),
    time, progress: time / 180, respawns: 0,
    index: 0, s: time * 80, speed: 80, boost: 1, grounded: true, boosting: false,
    ...changes,
  }
}

test('ghost saves a three-minute 120 Hz run with rapid boost taps in under 96 kB', () => {
  const recorder = createRecorder()
  for (let t = 0; t <= 180 * 120; t++) {
    recorder.record(frame(t / 120, { boosting: t % 2 === 0, grounded: t % 360 < 230 }))
  }
  recorder.record(frame(180.015, { finished: true, progress: 1 }))
  const data = recorder.finish()
  assert.equal(data.v, 2)
  assert.ok(JSON.stringify(data).length < 96_000)
  assert.equal(sampleGhost(data, 180.015).progress, 1)
  assert.equal(sampleGhost(data, 180.016), null)
  assert.equal(sampleGhost(data, -1), null)
  // Random access after the run ends, including negative world coordinates.
  const middle = sampleGhost(data, 90.117)
  assert.ok(middle.pos.distanceTo(frame(90.117).pos) < 0.05)
  assert.ok(Math.abs(middle.progress - 90.117 / 180) < 0.0001)
  assert.equal(sampleGhost(data, 0).progress, 0)
})

test('shortcut switches route distance and discrete flags only at the recorded gate time', () => {
  const recorder = createRecorder()
  recorder.record(frame(0, { s: 1200 }))
  recorder.record(frame(0.05, { index: 3, s: 0.125, grounded: false, boosting: true, speed: 94, boost: 0.8 }))
  recorder.record(frame(0.15, { index: 3, s: 10.125, grounded: false, boosting: true, speed: 106, boost: 0.6 }))
  const data = recorder.finish()
  const before = sampleGhost(data, 0.049)
  assert.equal(before.index, 0)
  assert.equal(before.grounded, true)
  assert.equal(before.boosting, false)
  assert.ok(Math.abs(before.s - 1203.92) < 1e-6)
  const gate = sampleGhost(data, 0.05)
  assert.equal(gate.index, 3)
  assert.equal(gate.grounded, false)
  assert.equal(gate.boosting, true)
  assert.equal(gate.s, 0.125)
  const between = sampleGhost(data, 0.1)
  assert.equal(between.speed, 100)
  assert.equal(between.boost, 0.7)
  assert.equal(between.s, 5.125)
})

test('orientation interpolates around the local forward axis through a banked turn', () => {
  const recorder = createRecorder()
  recorder.record(frame(0))
  recorder.record(frame(1, { up: new Vector3(-1, 0, 0) }))
  const halfway = sampleGhost(recorder.finish(), 0.5)
  assert.ok(halfway.up.angleTo(new Vector3(-1, 1, 0)) < 0.01)
  assert.ok(halfway.forward.angleTo(new Vector3(0, 0, -1)) < 0.01)
  assert.ok(Math.abs(halfway.up.dot(halfway.forward)) < 1e-6)
})

test('recorded Eclipse bot runs retain position and orientation through jumps and shortcuts', () => {
  for (const index of [0, 1, 2]) {
    const { state, step, bot } = createRace(index)
    const recorder = createRecorder()
    const reference = []
    while (state.time < 180) {
      recorder.record(state)
      const { time, index, grounded, boosting, s } = state
      reference.push({ time, index, grounded, boosting, s, pos: state.pos.clone(), up: state.up.clone() })
      if (state.finished) break
      step(1 / 120, bot(true))
    }
    assert.ok(state.finished)
    const data = recorder.finish()
    let totalError = 0
    for (const point of reference) {
      const ghost = sampleGhost(data, point.time)
      assert.equal(ghost.index, point.index)
      assert.equal(ghost.grounded, point.grounded)
      assert.equal(ghost.boosting, point.boosting)
      assert.ok(Math.abs(ghost.s - point.s) < 1)
      totalError += point.pos.distanceTo(ghost.pos)
      assert.ok(point.up.angleTo(ghost.up) < 0.1)
    }
    assert.ok(totalError / reference.length < 0.06)
  }
})

test('respawn is a cut even when it happens before the next scheduled sample', () => {
  const recorder = createRecorder()
  recorder.record(frame(0))
  recorder.record(frame(0.025, { pos: new Vector3(-375, 4, 190), respawns: 1 }))
  const data = recorder.finish()
  assert.equal(sampleGhost(data, 0.024).pos.x, 0)
  assert.equal(sampleGhost(data, 0.025).pos.x, -375)
})

test('invalid, empty and unsupported replay files fail closed', () => {
  assert.equal(createRecorder().finish(), null)
  for (const data of [null, {}, { v: 2, frames: 'bad!' }, { v: 2, frames: btoa('abc') },
    { v: 2, frames: btoa('\0'.repeat(60)) }, { v: 1, frames: btoa('\0'.repeat(22)) }]) {
    assert.equal(sampleGhost(data, 1), null)
  }
})

test('score and time improve independently and the fastest ghost survives a reload', async (t) => {
  const values = new Map()
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) },
  })
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous)
    else delete globalThis.localStorage
  })
  const recorder = createRecorder()
  recorder.record(frame(0))
  const fast = recorder.finish()
  const { gold, silver, bronze } = medalTimes(0)
  assert.ok(gold < silver && silver < bronze)
  assert.equal(getRecord(0), null)
  assert.equal(saveRun(0, gold, 8, fast).isBest, true)
  assert.equal(saveRun(0, silver, 20, null).medal, 'Silber')
  assert.equal(saveRun(0, bronze, 1, null).medal, 'Bronze')
  assert.equal(saveRun(0, bronze + 0.01, 2, null).medal, '')
  assert.equal(saveRun(0, gold, 1, null).isBest, false)
  const reloaded = await import('../arcade/rift-rush/src/records.js?reload')
  assert.deepEqual(reloaded.getRecord(0), {
    best: gold, score: 20, medal: 'Gold', data: fast, persistent: true,
  })
  assert.equal(reloaded.getRecord(1), null)
  assert.throws(() => saveRun(0, NaN, 0, null), RangeError)
  // Denied or exhausted browser storage keeps the current session usable.
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    get() { throw new Error('denied') },
  })
  assert.equal(getRecord(1), null)
  assert.equal(saveRun(1, 95, 4, fast).persistent, false)
  assert.equal(getRecord(1).best, 95)
})
