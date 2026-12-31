import test from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import { courses, sample, createRace, dimensionAt } from '../arcade/rift-rush/src/race.js'

const dt = 1 / 120
const mainCourses = courses.map((c, i) => [i, c]).filter(([, c]) => c.from === undefined)
const near = (a, b, tolerance = 1e-6) => assert.ok(Math.abs(a - b) < tolerance, `${a} vs ${b}`)
function simulate(race, seconds, control, stop = () => false) {
  const events = []
  for (let frame = 0; frame < Math.ceil(seconds / dt); frame++) {
    const id = race.state.eventId
    race.step(dt, control(race.state))
    if (race.state.eventId !== id) events.push(race.state.eventType)
    if (stop(race.state)) break
  }
  return events
}

test('Tracks have continuous orthonormal driving frames, including both vertical loops', () => {
  const origin = sample(courses[0], 0)
  near(origin.p.length(), 0)
  near(origin.forward.z, -1)
  near(sample(courses[0], -20).p.z, 20)
  for (const course of courses) {
    let last = sample(course, 0)
    for (let s = 1; s <= course.length; s++) {
      const current = sample(course, s)
      const { up, forward, right, p } = current
      near(up.length(), 1)
      near(forward.length(), 1)
      near(right.length(), 1)
      near(forward.dot(up), 0)
      near(new Vector3().crossVectors(forward, up).dot(right), 1)
      assert.ok(last.up.angleTo(up) < .06, `${course.name} roll at ${s} m`)
      assert.ok(last.forward.angleTo(forward) < .04, `${course.name} bend at ${s} m`)
      near(p.distanceTo(last.p), 1, .02)
      last = current
    }
    for (const s of course.checkpoints) assert.ok(!sample(course, s).gap)
  }
  const helix = courses[1]
  let inversions = 0, inverted = false
  for (let s = helix.checkpoints[1]; s < helix.checkpoints[2]; s += 2) {
    const { up } = sample(helix, s)
    if (!inverted && up.y < -.9) inversions++
    inverted = up.y < -.9
  }
  assert.equal(inversions, 2)
})

function complete(index, shortcuts) {
  const race = createRace(index)
  const { state: s } = race
  const checkpoints = new Set()
  let previousProgress = 0
  const up = s.up.clone(), pos = s.pos.clone()
  const events = simulate(race, 180, () => race.bot(shortcuts), () => {
    assert.ok(s.progress >= previousProgress && s.progress <= 1)
    assert.ok(s.boost >= 0 && s.boost <= 1)
    assert.ok(s.height >= 0 && s.height < 50)
    assert.ok(pos.distanceTo(s.pos) < 1.65, `position discontinuity at ${s.index}:${s.s}`)
    assert.ok(up.angleTo(s.up) < .06, `roll discontinuity at ${s.index}:${s.s}`)
    checkpoints.add(s.checkpoint)
    previousProgress = s.progress
    up.copy(s.up)
    pos.copy(s.pos)
    return s.finished
  })
  assert.ok(s.finished)
  assert.ok(s.time >= 90 && s.time <= 180)
  assert.equal(s.progress, 1)
  assert.equal(s.respawns, 0)
  assert.equal(s.eventType, 'finish')
  assert.equal(s.splits.length, s.checkpoint)
  assert.equal(checkpoints.size, s.checkpoint + 1)
  const finishTime = s.time
  race.step(dt, race.bot())
  assert.equal(s.time, finishTime)
  return { s, events }
}

for (const [index, course] of mainCourses) {
  test(course.name + ' can be completed with all ramps, pads and checkpoints', () => {
    const { s, events } = complete(index, false)
    assert.equal(s.checkpoint, course.checkpoints.length)
    assert.deepEqual(s.shortcuts, [])
    assert.equal(events.filter(type => type === 'jump').length, course.gaps.length)
    assert.equal(events.filter(type => type === 'pad').length, course.boosts.length)
    assert.ok(events.includes('perfect'))
    assert.ok(s.score > 0)
  })
}

test('Nadelöhr and Flip can be chained for a faster finish on the underside of Orbit', () => {
  for (const index of [0, 2]) {
    const { s } = complete(index, true)
    assert.deepEqual(s.shortcuts, index === 0 ? ['needle', 'flip'] : ['flip'])
    assert.ok(s.time + 5 < complete(index, false).s.time)
    assert.equal(s.index, 0)
    assert.equal(s.inverted, true)
    near(s.up.dot(sample(courses[0], courses[0].length).up), -1)
  }
})

test('Taking only Nadelöhr gives a time advantage even when Flip is missed', () => {
  const race = createRace(0)
  simulate(race, 150, s => race.bot(s.index === 0), s => s.finished)
  assert.deepEqual(race.state.shortcuts, ['needle'])
  assert.ok(race.state.finished && race.state.respawns === 0)
  assert.equal(race.state.index, 2)
  assert.ok(race.state.time + 4 < complete(0, false).s.time)
})

test('All ramps clear the far edge across slow, cruising and boosted approaches', () => {
  for (const [index, course] of mainCourses) {
    for (const [a, b] of course.gaps) {
      for (const speed of [45, 64, 78, 82, 105, 119]) {
        for (const boost of [false, true]) {
          const race = createRace(index)
          race.teleport(index, a - .1)
          race.state.speed = speed
          const events = simulate(race, 8, () => ({ ...race.bot(false), boost }), s => {
            assert.ok(s.height >= 0 && s.respawns === 0)
            if (s.s < b) assert.ok(!s.grounded)
            return s.grounded
          })
          assert.ok(events.includes('jump'))
          assert.equal(events.filter(t => t === 'jump').length, 1, 'Cleared two consecutive ramps without landing')
          const hit = race.state.lastContact
          assert.ok(hit && hit.kind === 'deck' && hit.s >= b)
          assert.ok(hit.time <= race.state.time && race.state.time - hit.time <= dt)
          assert.ok(hit.normalSpeed > 0)
          const deck = sample(course, hit.s)
          near(hit.normal.dot(deck.up), 1)
          near(hit.point.distanceTo(deck.p.addScaledVector(deck.right, hit.x)), 0)
          assert.ok(race.state.grounded && race.state.s >= b, course.name + ' at ' + a)
        }
      }
    }
  }
})

test('Tunnel steering completes multiple full turns and jumping crosses its diameter', () => {
  const race = createRace(1)
  const [start, end] = courses[1].tunnels[0]
  race.teleport(1, start + 5)
  const s = race.state
  simulate(race, 8, () => ({ steer: 1 }))
  assert.ok(s.angle > 4 * Math.PI)
  simulate(race, 1, () => ({}))
  const angle = s.angle
  simulate(race, .47, () => ({ jump: true }))
  const f = sample(courses[1], s.s)
  assert.ok(!s.grounded)
  assert.ok(s.pos.distanceTo(f.p.addScaledVector(f.up, f.width / 2)) < .5)
  simulate(race, .5, () => ({}))
  assert.ok(s.grounded)
  near(s.angle - angle, Math.PI, .01)
  const hit = s.lastContact
  assert.equal(hit.kind, 'tube')
  const wall = sample(courses[1], hit.s)
  const centre = wall.p.addScaledVector(wall.up, wall.width / 2)
  near(centre.distanceTo(hit.point), wall.width / 2)
  near(centre.sub(hit.point).normalize().dot(hit.normal), 1)
  simulate(race, 15, () => ({ steer: 1 }), () => s.s >= end)
  assert.ok(!s.tunnel && s.grounded && !s.respawns)
  near(s.angle, 0)
})

test('Side pads require the correct racing line and trigger at most once', () => {
  const [a, b, x] = courses[0].boosts[1]
  for (const position of [0, x]) {
    const race = createRace()
    race.teleport(0, a - .1)
    race.state.x = position
    const events = simulate(race, 1, () => ({}), s => s.s > b)
    assert.equal(events.filter(t => t === 'pad').length, position ? 1 : 0)
  }
})

test('A missed gate stays on the main road, even under boost', () => {
  for (const index of [0, 2]) {
    const { s, x } = courses[index].gate
    const race = createRace(index)
    race.teleport(index, s - 5)
    race.state.x = x
    const events = simulate(race, .3, () => ({ boost: true }))
    assert.ok(events.includes('boost') && !events.includes('shortcut'))
    assert.equal(race.state.index, index)
    assert.ok(race.state.boost < 1)
  }
})

test('Edge risk awards a near miss, falling resets to a checkpoint, Zen contains the rider', () => {
  for (const mode of ['time', 'zen']) {
    const race = createRace(0, mode)
    const checkpoint = courses[0].checkpoints[0]
    race.teleport(0, checkpoint - 10)
    simulate(race, .4, () => ({}))
    const events = simulate(race, 2, () => ({ steer: 1 }), s => s.respawns > 0)
    if (mode === 'time') {
      assert.deepEqual(events, ['near', 'fall', 'respawn'])
      near(race.state.s, checkpoint, 1)
      assert.equal(race.state.combo, 1)
    } else {
      assert.equal(race.state.respawns, 0)
      assert.ok(race.state.x < courses[0].width / 2)
    }
  }
})

test('Long bends do not cause involuntary falls without steering, with or without boost', () => {
  for (const index of mainCourses.map(([i]) => i)) {
    for (const boost of [false, true]) {
      const race = createRace(index)
      let excursion = 0
      simulate(race, 180, () => ({ boost }), s => {
        excursion = Math.max(excursion, Math.abs(s.x))
        return s.finished
      })
      assert.ok(race.state.finished)
      assert.equal(race.state.respawns, 0)
      assert.deepEqual(race.state.shortcuts, [])
      if (index === 0) assert.ok(excursion < courses[0].width * .2)
    }
  }
})

test('Repeated flat hops and repeated wall changes do not generate landing bonuses', () => {
  for (const [index, distance] of [[0, 260], [1, courses[1].tunnels[0][0] + 60]]) {
    const race = createRace(index)
    race.teleport(index, distance)
    let held = false
    const events = simulate(race, 4.5, () => ({ jump: held = !held }))
    assert.ok(events.filter(t => t === 'land').length >= 4)
    assert.ok(!events.includes('perfect'))
    assert.equal(race.state.score, 0)
    assert.equal(race.state.combo, 1)
  }
})

test('A respawn retains banked points but cannot duplicate pad and near-miss scores', () => {
  const race = createRace()
  const drive = () => race.bot(false)
  simulate(race, 20, drive, s => s.checkpoint === 1)
  const banked = race.state.score
  assert.ok(banked > 0)
  for (let i = 1; i <= 2; i++) {
    simulate(race, 5, drive, s => s.s > courses[0].boosts[1][1])
    assert.ok(race.state.score > banked)
    simulate(race, 2, () => ({ steer: -1 }), s => s.respawns === i)
    assert.equal(race.state.respawns, i)
    assert.equal(race.state.score, banked)
  }
})

test('Weaving in and out of the same edge zone only awards one near miss', () => {
  const race = createRace()
  race.teleport(0, 260)
  let passes = 0, close = false
  const events = simulate(race, 5, s => {
    if (s.x > 10.1 && !close) {
      close = true
      passes++
    }
    if (s.x < 7) close = false
    const target = close ? 6 : 10.5
    return { steer: (target - s.x) * .46 - s.lateralSpeed * .052 }
  })
  assert.ok(passes >= 2)
  assert.equal(events.filter(t => t === 'near').length, 1)
  assert.equal(race.state.respawns, 0)
})

test('All six Eclipse routes preserve v0.1.0 finish ticks and scores', () => {
  for (const [index, cuts, ticks, points] of [
    [0,0,12630,16375], [0,1,12046,25950], [0,2,10919,26625],
    [1,0,13862,19125], [2,0,12689,26400], [2,1,11502,27075],
  ]) {
    const race = createRace(index)
    simulate(race, 180, s => race.bot(s.shortcuts.length < cuts), s => s.finished)
    assert.equal(race.state.shortcuts.length, cuts)
    assert.equal(Math.round(race.state.time / dt), ticks)
    assert.equal(race.state.score, points)
  }
})

test('Prisma changes the gravity field at three portals and lands on wall, ceiling and floor', () => {
  const race = createRace(5)
  const c = courses[5]
  assert.equal(c.id, 'prisma')
  assert.equal(c.portals.length, 3)
  assert.equal(dimensionAt(courses[0], courses[0].length), 0)
  assert.ok(c.tunnels.every(([a, b]) => b - a > 1400))
  const changes = [], arrivals = []
  let previous, dimension = 0
  const events = simulate(race, 180, () => ({}), s => {
    near(s.gravity.clone().normalize().dot(s.up), -1)
    if (s.dimension !== dimension) {
      assert.equal(s.dimension, dimension + 1)
      assert.ok(s.s >= c.portals[dimension] && s.s < c.portals[dimension] + 1)
      changes.push(s.time)
      dimension = s.dimension
    }
    if (s.lastContact && s.lastContact !== previous) {
      previous = s.lastContact
      arrivals[s.dimension] ||= previous.normal
    }
    return s.finished
  })
  assert.equal(events.filter(t => t === 'portal').length, 3)
  assert.ok(changes[0] > 4.5 && changes[0] < 5.5)
  assert.ok(Math.abs(arrivals[1].y) < .15)
  assert.ok(arrivals[2].y < -.85)
  assert.ok(arrivals[3].y > .85)
  for (const [i, distance] of c.portals.entries()) {
    race.teleport(5, distance - .1)
    assert.equal(race.state.dimension, i)
    race.step(dt)
    assert.equal(race.state.dimension, i + 1)
  }
})

test('Airborne Prisma takes a free chord and can be steered onto different landing lines', () => {
  const c = courses[5]
  const [a, b] = c.gaps[0]
  const hits = []
  for (const steer of [-1, 1]) {
    const race = createRace(5)
    race.teleport(5, a - .1)
    race.step(dt)
    const s = race.state
    const start = s.s
    const origin = sample(c, start).p
    const length = b - a + 19
    const target = sample(c, start + length).p
    simulate(race, .42, () => ({ steer }))
    assert.ok(!s.grounded)
    const centre = s.pos.clone().addScaledVector(s.right, -s.x).addScaledVector(s.up, -1 - s.height)
    near(centre.distanceTo(origin.lerp(target, (s.s - start) / length)), 0)
    assert.ok(centre.distanceTo(sample(c, s.s).p) > .3)
    simulate(race, 5, () => ({}), s => s.grounded)
    assert.ok(s.grounded && s.s > b && !s.respawns)
    hits.push(s.lastContact)
  }
  assert.ok(hits[1].x - hits[0].x > 4)
  assert.ok(hits[0].point.distanceTo(hits[1].point) > 4)
})

test('High-speed manual hops settle before tunnel entrances without a vertical snap', () => {
  for (const [index, course] of mainCourses) {
    for (const [entry] of course.tunnels) {
      const race = createRace(index)
      race.teleport(index, entry - 70)
      race.state.speed = 119
      const previous = race.state.pos.clone()
      const events = simulate(race, 2, () => ({ jump: true, boost: true }), s => {
        assert.ok(previous.distanceTo(s.pos) < 1.5)
        previous.copy(s.pos)
        return s.tunnel
      })
      assert.ok(events.includes('jump') && events.includes('land'))
      assert.ok(race.state.tunnel && race.state.grounded)
    }
  }
})
