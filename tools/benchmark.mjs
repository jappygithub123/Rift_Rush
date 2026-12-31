// node tools/benchmark.mjs [--iterations=5] [--json]
// Optional V8 call graph: node --cpu-prof tools/benchmark.mjs --iterations=50
// Timings cover bot input and simulation only, excluding rendering and audio.
import { performance } from 'node:perf_hooks'
import { parseArgs } from 'node:util'
import { strict as assert } from 'node:assert'

const { values } = parseArgs({
  options: {
    iterations: { type: 'string', default: '5' },
    json: { type: 'boolean', default: false },
  },
})
const iterations = Number(values.iterations)
assert.ok(Number.isInteger(iterations) && iterations > 0 && iterations <= 1000,
  'Bitte --iterations zwischen 1 und 1000 wählen.')

const hz = 120
const dt = 1 / hz
const start = performance.now()
const { createRace, courses } = await import('../arcade/rift-rush/src/race.js')
const importMs = performance.now() - start
const routes = [
  [0, []], [0, ['needle']], [0, ['needle', 'flip']],
  [1, []], [2, []], [2, ['flip']], [5, []],
]
let peakHeap = process.memoryUsage().heapUsed

function run(index, shortcuts, batches) {
  const { state, bot, step } = createRace(index)
  let ticks = 0, wallMs = 0
  while (!state.finished && ticks < hz * 180) {
    // Time one simulated second at a time to amortize the clock cost.
    const before = ticks
    const t0 = performance.now()
    while (!state.finished && ticks < before + hz) {
      step(dt, bot(state.shortcuts.length < shortcuts.length))
      ticks++
    }
    const elapsed = performance.now() - t0
    wallMs += elapsed
    if (batches && ticks - before === hz) batches.push(elapsed)
    if (ticks % (hz * 5) === 0 || state.finished) {
      peakHeap = Math.max(peakHeap, process.memoryUsage().heapUsed)
    }
  }
  assert.ok(state.finished && state.time >= 90, 'Rennzeit muss innerhalb von 90–180 s liegen.')
  assert.equal(state.respawns, 0)
  assert.deepEqual(state.shortcuts, shortcuts)
  assert.equal(state.progress, 1)
  return { ticks, wallMs, score: state.score, splits: state.splits }
}

function routeLength(index, shortcuts) {
  let course = courses[index], start = 0, distance = 0
  for (const id of shortcuts) {
    const link = courses[course.gate.index]
    assert.equal(link.id, id)
    distance += course.gate.s - start + link.length
    course = courses[link.to]
    start = course.rejoin
  }
  return distance + course.length - start
}

// Warm up every path. Keep the bot and the fixed tick rate identical to play.
const baseline = routes.map(([index, shortcuts]) => run(index, shortcuts))
const batches = []
const totals = routes.map(() => 0)
const cpuStart = process.cpuUsage()
for (let i = 0; i < iterations; i++) {
  for (const [j, [index, shortcuts]] of routes.entries()) {
    const actual = run(index, shortcuts, batches)
    const expected = baseline[j]
    assert.equal(actual.ticks, expected.ticks)
    assert.equal(actual.score, expected.score)
    assert.deepEqual(actual.splits, expected.splits)
    totals[j] += actual.wallMs
  }
}
const cpu = process.cpuUsage(cpuStart)
const peakRss = process.resourceUsage().maxRSS / 1024
const round = n => Number(n.toFixed(3))
batches.sort((a, b) => a - b)
const quantile = p => round(batches[Math.ceil(p * batches.length) - 1])
const tickCount = baseline.reduce((n, r) => n + r.ticks, 0) * iterations
const elapsedMs = totals.reduce((sum, n) => sum + n)
const report = {
  node: process.version, platform: process.platform, arch: process.arch, hz, iterations,
  importMs: round(importMs), peakRssMiB: round(peakRss), sampledPeakHeapMiB: round(peakHeap / 2 ** 20),
  ticks: tickCount, ticksPerSecond: Math.round(tickCount * 1000 / elapsedMs),
  cpuUserMs: round(cpu.user / 1000), cpuSystemMs: round(cpu.system / 1000),
  msPer120Ticks: { p50: quantile(.5), p95: quantile(.95), max: quantile(1) },
  routes: routes.map(([index, shortcuts], i) => ({
    route: [courses[index].name, ...shortcuts.map(id => courses.find(c => c.id === id).name)].join(' → '),
    timeSec: round(baseline[i].ticks / hz),
    meanKmh: round(3.6 * routeLength(index, shortcuts) * hz / baseline[i].ticks),
    score: baseline[i].score,
    checkpoints: baseline[i].splits.length, meanRunMs: round(totals[i] / iterations),
  })),
}

if (values.json) {
  console.log(JSON.stringify(report, null, 2))
} else {
  console.log(`Eclipse & Neon Abyss • Node ${report.node} • ${report.platform}/${report.arch} • ${hz} Hz • ${iterations} Durchläufe pro Variante`)
  console.table(report.routes)
  console.log(`Bot und Physik ohne Grafik oder Audio • ${report.ticksPerSecond} Schritte/s`)
  console.log(`Je 120 Schritte • Median ${report.msPer120Ticks.p50} ms • P95 ${report.msPer120Ticks.p95} ms • Maximum ${report.msPer120Ticks.max} ms`)
  console.log(`Modulimport ${report.importMs} ms • CPU User ${report.cpuUserMs} ms • CPU System ${report.cpuSystemMs} ms`)
  console.log(`RSS-Spitze des Node-Prozesses ${report.peakRssMiB} MiB • Höchste Heap-Stichprobe ${report.sampledPeakHeapMiB} MiB`)
}
