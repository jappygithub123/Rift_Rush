// Only the selected track is streamed. Vite resolves the same URLs as data
// URIs when creating a self-contained offline build.
const urls = import.meta.glob('./sound/*.mp3', { eager:true, query:'?url', import:'default' })
export const soundtrack = [
  ['photon', 'Photon Drift'], ['solar', 'Solar Flare'], ['amethyst', 'Amethyst'],
  ['horizon', 'Event Horizon'], ['eclipse', 'Eclipse']
].map(([id,title]) => ({id, title, url:urls['./sound/'+id+'.mp3']}))

export function trackFor(route, selection) {
  return soundtrack.find(song=>song.id===selection) ?? soundtrack[route===5?0:4]
}

const clamp = (x, min = 0, max = 1) => Math.min(max, Math.max(min, x))

function gain(ctx, output, level = 0) {
  const node = ctx.createGain()
  node.gain.value = level
  node.connect(output)
  return node
}

function filter(ctx, output, type, hz, q) {
  const node = ctx.createBiquadFilter()
  node.type = type
  node.frequency.value = hz
  node.Q.value = q
  node.connect(output)
  return node
}

// Two independent channels keep the wind wide even when steering straight.
function makeNoise(ctx) {
  const noise = ctx.createBuffer(2, 3 * ctx.sampleRate, ctx.sampleRate)
  for (let channel = 0; channel < 2; channel++) {
    const data = noise.getChannelData(channel)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  }
  return noise
}

function noiseLoop(ctx, buffer, output, rate) {
  const source = ctx.createBufferSource()
  source.buffer = buffer
  source.loop = true
  source.playbackRate.value = rate
  source.connect(output)
  source.start()
  return source
}

function spatial(ctx, output, pan, endPan = pan, duration = 0) {
  if (!ctx.createStereoPanner) return output
  const node = ctx.createStereoPanner()
  node.pan.setValueAtTime(clamp(pan, -1, 1), ctx.currentTime)
  if (duration) node.pan.linearRampToValueAtTime(clamp(endPan, -1, 1), ctx.currentTime + duration)
  node.connect(output)
  return node
}

function makeGraph(ctx) {
  const limiter = ctx.createDynamicsCompressor()
  limiter.threshold.value = -12
  limiter.knee.value = 8
  limiter.ratio.value = 6
  limiter.connect(ctx.destination)
  const fx = gain(ctx, limiter)
  const music = gain(ctx, limiter)

  // Stream the soundtrack instead of keeping a whole decoded track in memory.
  const player = new Audio()
  player.preload = 'none'
  const analyser = ctx.createAnalyser()
  analyser.fftSize = 2048
  analyser.smoothingTimeConstant = 0.18
  // Fade on the audio clock so the seam stays soft on a slow frame.
  const seamNode = gain(ctx, analyser, 1)
  const seam = seamNode.gain
  const source = ctx.createMediaElementSource(player)
  source.connect(seamNode)
  function scheduleFade() {
    const remaining = player.duration - player.currentTime
    if (player.paused || !Number.isFinite(remaining)) return
    const now = ctx.currentTime
    seam.cancelScheduledValues(now)
    // A looping HTMLMediaElement may fire "playing" before a previously
    // scheduled fade-in has run. Always restore gain on the new pass.
    seam.setValueAtTime(seam.value, now)
    seam.linearRampToValueAtTime(1, now + 0.015)
    if (remaining > 0.08) {
      const end = now + remaining
      seam.setValueAtTime(1, end - 0.06)
      seam.linearRampToValueAtTime(0, end - 0.01)
      seam.setValueAtTime(0, end + 0.005)
      seam.linearRampToValueAtTime(1, end + 0.025)
    }
  }
  player.addEventListener('playing', scheduleFade)
  player.addEventListener('timeupdate', () => {
    const remaining = player.duration - player.currentTime
    if (remaining < 1 && remaining > 0.1) scheduleFade()
  })
  analyser.connect(music)
  const bins = new Float32Array(analyser.frequencyBinCount)
  const low = Math.ceil(40 * analyser.fftSize / ctx.sampleRate)
  const high = Math.ceil(165 * analyser.fftSize / ctx.sampleRate)
  let average = 0
  function bassAttack(dt) {
    analyser.getFloatFrequencyData(bins)
    let sum = 0
    for (let i = low; i <= high; i++) sum += 10 ** (bins[i] * 0.1)
    const power = Math.sqrt(sum)
    average += (power - average) * (1 - Math.exp(-dt * 3))
    return clamp((power - average) / (average + 0.025))
  }

  const bus = gain(ctx, fx, 1)
  const noise = makeNoise(ctx)
  // Tunnel return with a low-pass reflecting wall and short feedback.
  const delay = ctx.createDelay(0.2)
  delay.delayTime.value = 0.086
  const wall = filter(ctx, fx, 'lowpass', 2400, 0.4)
  delay.connect(wall)
  wall.connect(gain(ctx, delay, 0.38))
  const echo = gain(ctx, delay)
  bus.connect(echo)
  const motion = spatial(ctx, bus, 0)
  const air = gain(ctx, motion)
  const wind = filter(ctx, air, 'bandpass', 680, 0.65)
  const canopy = filter(ctx, wind, 'lowpass', 6000, 0.4)
  noiseLoop(ctx, noise, canopy, 1)
  const contact = gain(ctx, motion)
  const shell = filter(ctx, contact, 'bandpass', 130, 4)
  const roll = noiseLoop(ctx, noise, shell, 0.58)
  const boost = gain(ctx, motion)
  const jet = filter(ctx, boost, 'bandpass', 1100, 2.4)
  noiseLoop(ctx, noise, jet, 1.4)

  // Each transient has a finite source lifetime and a click-free envelope.
  function sweep(type, from, to, duration, level, pan = 0, endPan = pan) {
    const now = ctx.currentTime
    const envelope = gain(ctx, spatial(ctx, bus, pan, endPan, duration))
    const attack = type === 'noise' ? duration * 0.23 : 0.009
    envelope.gain.setValueAtTime(0, now)
    envelope.gain.linearRampToValueAtTime(level, now + attack)
    envelope.gain.exponentialRampToValueAtTime(0.0001, now + duration)
    let node
    let pitch
    if (type === 'noise') {
      const tone = filter(ctx, envelope, 'bandpass', from, 1.5)
      node = ctx.createBufferSource()
      node.buffer = noise
      node.connect(tone)
      pitch = tone.frequency
    } else {
      node = ctx.createOscillator()
      node.type = type
      node.connect(envelope)
      pitch = node.frequency
    }
    pitch.setValueAtTime(from, now)
    pitch.exponentialRampToValueAtTime(to, now + duration)
    node.start(now)
    node.stop(now + duration)
  }

  function move(state) {
    const now = ctx.currentTime
    const velocity = clamp(state.speed / 90, 0, 1.4)
    const pan = state.tunnel ? Math.sin(state.angle || 0) : clamp(state.x / 7, -1, 1)
    motion.pan?.setTargetAtTime(pan * 0.4, now, 0.1)
    air.gain.setTargetAtTime(velocity ** 2 * 0.46, now, 0.15)
    wind.frequency.setTargetAtTime(290 + velocity * 900, now, 0.11)
    canopy.frequency.setTargetAtTime(state.grounded ? 6000 : 1250, now, 0.07)
    roll.playbackRate.setTargetAtTime(0.28 + velocity * 0.46, now, 0.08)
    shell.frequency.setTargetAtTime((state.tunnel ? 190 : 110) + velocity * 128, now, 0.07)
    contact.gain.setTargetAtTime(state.grounded ? velocity * 0.95 : 0, now, 0.024)
    boost.gain.setTargetAtTime(state.boosting ? 0.56 : 0, now, 0.06)
    jet.frequency.setTargetAtTime(840 + velocity * 1200, now, 0.12)
    echo.gain.setTargetAtTime(state.tunnel ? 0.55 : 0, now, 0.15)
    return pan
  }
  function coast() {
    for (const layer of [air, contact, boost, echo]) {
      layer.gain.setTargetAtTime(0, ctx.currentTime, 0.09)
    }
  }
  return { ctx, fx, music, player, bassAttack, sweep, move, coast }
}

export function createAudio(onTrack) {
  let graph
  let running = false
  let beat = 0
  let effectsLevel = 0.75
  let musicLevel = 0.55
  let previous
  let stopMusic, sleep
  let current, mix = true

  function choose(song, automatic) {
    if (!graph) return
    mix = automatic
    graph.player.loop = !mix
    if (song !== current) {
      graph.player.src = song.url
      current = song
      onTrack?.(song)
    }
    if (running && musicLevel > 0) graph.player.play().catch(() => {})
  }

  function next() {
    if (graph && running) choose(soundtrack[(soundtrack.indexOf(current)+1)%soundtrack.length],mix)
  }

  function unlock() {
    const Context = window.AudioContext || window.webkitAudioContext
    if (!Context) return
    if (!graph) {
      let context
      try {
        context = new Context({ latencyHint: 'interactive' })
        graph = makeGraph(context)
        graph.player.addEventListener('ended', () => { if (mix) next() })
      } catch {
        context?.close().catch(() => {})
        return
      }
    }
    if (graph.ctx.state !== 'running') graph.ctx.resume().catch(() => {})
  }

  function setVolume(sfx, music) {
    effectsLevel = clamp(sfx)
    musicLevel = clamp(music)
    if (!graph || !running) return
    const now = graph.ctx.currentTime
    graph.fx.gain.setTargetAtTime(effectsLevel, now, 0.025)
    graph.music.gain.setTargetAtTime(musicLevel, now, 0.06)
    if (musicLevel > 0 && graph.player.paused && current) graph.player.play().catch(() => {})
    else if (!musicLevel) graph.player.pause()
  }

  function resume(song, automatic = true) {
    clearTimeout(stopMusic)
    clearTimeout(sleep)
    unlock()
    running = true
    previous = null
    if (song) choose(song, automatic)
    setVolume(effectsLevel, musicLevel)
  }

  function pause(finish = false) {
    running = false
    beat = 0
    if (!graph) return
    if (!finish) graph.fx.gain.setTargetAtTime(0, graph.ctx.currentTime, 0.01)
    graph.music.gain.setTargetAtTime(0, graph.ctx.currentTime, finish ? 0.04 : 0.01)
    graph.coast()
    clearTimeout(stopMusic)
    clearTimeout(sleep)
    stopMusic = setTimeout(() => graph.player.pause(), finish ? 220 : 65)
    sleep = setTimeout(() => graph.ctx.suspend().catch(() => {}), finish ? 1050 : 80)
  }

  function update(state, dt) {
    if (!graph || !running) return
    const { sweep } = graph
    if (state.finished) {
      pause(true)
      sweep('noise', 700, 5000, 0.9, 0.68, -1, 1)
      sweep('triangle', 120, 970, 0.84, 0.19)
      return
    }
    const pan = graph.move(state)
    beat = Math.max(beat * Math.exp(-dt * 9), musicLevel > 0 ? graph.bassAttack(dt) : 0)
    if (previous && state.time >= previous.time) {
      const event = previous.eventId !== state.eventId ? state.eventType : ''
      if (state.respawns !== previous.respawns) {
        sweep('triangle', 320, 42, 0.56, 0.26)
      } else if (state.grounded !== previous.grounded) {
        if (state.grounded) {
          sweep('sine', 155, 40, 0.32, 0.64)
          sweep('noise', 1500, 240, 0.21, 0.7, pan)
          if (event === 'perfect') sweep('sine', 500, 1400, 0.22, 0.15)
        } else {
          sweep('noise', 390, 3500, 0.32, 0.58, pan, -pan)
        }
      }
      if ((state.boosting && !previous.boosting) || event === 'pad') {
        sweep('triangle', 57, 284, 0.42, 0.35)
        sweep('noise', 180, 4000, 0.56, 0.88)
      }
      if (state.dimension > previous.dimension && state.respawns === previous.respawns) {
        sweep('noise', 270, 4600, .66, .72, -.85, .85)
        sweep('sine', 150, 42, .83, .4)
        sweep('noise', 2600, 180, 1.15, .41, .85, -.85)
      } else if (event === 'near') {
        sweep('noise', 3600, 370, 0.32, 0.95, pan, -pan)
      } else if (event === 'shortcut') {
        sweep('noise', 1400, 80, 0.7, 0.9, pan, -pan)
        sweep('sine', 150, 760, 0.6, 0.26, -pan, pan)
      } else if (state.tunnel !== previous.tunnel) {
        sweep('noise', 2400, 120, 0.46, 0.58)
      } else if (state.tunnel && Math.floor(state.s / 37) > Math.floor(previous.s / 37)) {
        // Light strips are spaced 37 m apart in the tunnel shader.
        sweep('noise', 1500, 320, 0.19, 0.28, pan, -pan)
      } else if (previous.s < 76 && state.s >= 76) {
        sweep('noise', 2600, 290, 0.3, 0.74, -0.75, 0.75)
      }
      if (state.checkpoint > previous.checkpoint) sweep('sine', 880, 1710, 0.18, 0.12)
    }
    const { eventId, grounded, boosting, tunnel, time, checkpoint, respawns, s } = state
    previous = { eventId, grounded, boosting, tunnel, time, checkpoint, respawns, s, dimension:state.dimension }
  }

  return { resume, pause, next, update, setVolume, getBeat: () => beat }
}
