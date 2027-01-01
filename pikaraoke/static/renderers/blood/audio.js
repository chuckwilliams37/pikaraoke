// Runs the audio commands 40..64 and 80..89 of src/audio/commands.blood with Web Audio.
// The engine holds the audio state; this host only builds the Web Audio nodes, schedules playback,
// samples registered analysers after each frame and reports ended events and analyser bytes in the
// next frame input of src/gpu/stream.blood.

const CONTEXT = 40, LISTENER = 41, AUDIO = 42, BUFFER = 43, FILTER = 44, SET_BUFFER = 45
const PLAY = 46, PAUSE = 47, STOP = 48, CONNECT = 49, SET_NODE_SOURCE = 50, DISCONNECT = 51
const SET_FILTERS = 52, SET_LOOP = 53, SET_DETUNE = 54, SET_RATE = 55, SET_VOLUME = 56
const MASTER_VOLUME = 57, LISTENER_FILTER = 58, ANALYSER = 59, DESTROY = 60
const LISTENER_TRANSFORM = 61, PANNER_TRANSFORM = 62, PANNER_SET = 63, ENDED = 64
const CHANNEL_BUFFER = 80, MATRIX = 81, EFFECT = 82, EFFECT_SET = 83, OUTPUT_DATA = 84
const DELAY = 1, SHAPER = 2, CHORUS = 3, CONVOLVER = 4
const OUTPUT_SAMPLES = 7

const FILTER_TYPES = ['lowpass', 'highpass', 'bandpass', 'lowshelf', 'highshelf', 'peaking', 'notch', 'allpass']
const DISTANCE = ['linear', 'inverse', 'exponential']

// The node that feeds what comes after a filter. An effect has many nodes.
const after = node => node.out ?? node

// Web Audio refuses an impulse at another rate than its context.
function atRate(context, buffer) {
  if (buffer.sampleRate === context.sampleRate) return buffer
  const step = buffer.sampleRate / context.sampleRate
  const made = context.createBuffer(buffer.numberOfChannels, Math.max(Math.round(buffer.length / step), 1), context.sampleRate)
  for (let channel = 0; channel < made.numberOfChannels; channel++) {
    const from = buffer.getChannelData(channel), to = made.getChannelData(channel)
    for (let i = 0; i < to.length; i++) {
      const at = i * step, low = Math.floor(at), mix = at - low
      // The step keeps the gain of the response.
      to[i] = ((from[low] ?? 0) * (1 - mix) + (from[low + 1] ?? from[low] ?? 0) * mix) * step
    }
  }
  return made
}

// input -> the nodes of the effect -> out, in the place of a filter. params has the AudioParams of each field.
function effect(context, kind, values, data) {
  const input = context.createGain(), output = context.createGain()
  const parts = [input, output], params = []
  const made = node => (parts.push(node), node)
  const gain = (from, value, to = output) => {
    const node = made(context.createGain())
    node.gain.value = value
    from.connect(node)
    node.connect(to)
    return node.gain
  }
  const delayed = (seconds, limit) => {
    const node = made(context.createDelay(limit))
    node.delayTime.value = seconds
    input.connect(node)
    return node
  }
  if (kind === DELAY) {
    const [time, feedback, dry, wet] = values
    const delay = delayed(time, 5)
    params.push([delay.delayTime], [gain(delay, feedback, delay)], [gain(input, dry)], [gain(delay, wet)])
  } else if (kind === SHAPER) {
    const shaper = made(context.createWaveShaper())
    if (data.length >= 2) shaper.curve = data
    input.connect(shaper)
    shaper.connect(output)
  } else if (kind === CHORUS) {
    const [time, depth, rate, dry, ...wet] = values
    const times = [], depths = [], rates = [], wets = []
    params.push(times, depths, rates, [gain(input, dry)])
    for (let i = 0; i < 3; i++) {
      const delay = delayed(time, 1)
      const lfo = made(context.createOscillator()), phase = i * Math.PI / 2
      lfo.setPeriodicWave(context.createPeriodicWave(Float32Array.of(0, Math.sin(phase)), Float32Array.of(0, Math.cos(phase))))
      lfo.frequency.value = rate
      depths.push(gain(lfo, depth, delay.delayTime))
      lfo.start()
      times.push(delay.delayTime)
      rates.push(lfo.frequency)
      wets.push([gain(delay, wet[i])])
    }
    params.push(...wets)
  } else if (kind === CONVOLVER) {
    const [dry, wet] = values
    const convolver = made(context.createConvolver())
    convolver.normalize = false
    if (data && [1, 2, 4].includes(data.numberOfChannels)) convolver.buffer = atRate(context, data)
    input.connect(convolver)
    params.push([], [gain(input, dry)], [gain(convolver, wet)])
  }
  return Object.assign(input, { out: output, parts, params })
}

export function audio(push) {
  let microphones
  const contexts = new Map()
  const nodes = new Map()
  const buffers = new Map()
  const listeners = new Map()
  const audios = new Map()
  const analysers = new Map()
  // The analysers of output data, by the voice or listener, and the requests of this frame.
  const taps = new Map()
  const asked = new Map()
  const releasedFilters = new Set()
  const closedContexts = new Set()
  let eventSeq = 0

  // Browsers start contexts created during frame execution suspended until a trusted user gesture.
  const resumeFromGesture = event => {
    if (!event.isTrusted) return
    for (const context of contexts.values()) {
      if (context.state === 'suspended') context.resume().catch(() => {})
    }
  }
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    for (const name of ['pointerdown', 'pointerup', 'mousedown', 'touchstart', 'touchend', 'keydown']) {
      window.addEventListener(name, resumeFromGesture, { capture: true, passive: true })
    }
  }

  function output(rec) { return rec.spatial ? rec.panner : rec.gain }

  // The last node of a voice, which feeds the listener.
  function tail(rec) { return rec.matrix?.merge ?? rec.gain }

  // gain -> two channels -> split -> four gains -> merge -> listener. The gains are leftFromLeft, rightFromLeft,
  // leftFromRight, rightFromRight.
  function matrix(rec, values) {
    const context = rec.context
    const input = context.createGain()
    // Two channels, so a mono voice has its sound in both.
    input.channelCount = 2
    input.channelCountMode = 'explicit'
    const split = context.createChannelSplitter(2), merge = context.createChannelMerger(2)
    const gains = values.map((value, i) => {
      const gain = context.createGain()
      gain.gain.value = value
      split.connect(gain, i >> 1)
      gain.connect(merge, 0, i & 1)
      return gain
    })
    input.connect(split)
    const listener = nodes.get(rec.listenerGainId)
    try { rec.gain.disconnect(listener) } catch {} // The listener is gone.
    rec.gain.connect(input)
    if (listener) merge.connect(listener)
    rec.matrix = { input, split, gains, merge }
  }

  function bufferNode(id) { return buffers.get(id)?.buffer ?? null }

  function releaseBuffer(id) {
    const rec = buffers.get(id)
    if (!rec || !rec.released) return
    for (const audio of audios.values()) {
      if (audio.bufferId === id || audio.sourceBufferId === id) return
    }
    buffers.delete(id)
  }

  function dropSourceBuffer(rec) {
    const id = rec.sourceBufferId
    if (!id) return
    rec.sourceBufferId = 0
    releaseBuffer(id)
  }

  function destroyBuffer(id) {
    const rec = buffers.get(id)
    if (!rec) return
    rec.released = true
    releaseBuffer(id)
  }

  function chain(rec, connect) {
    const source = rec.source
    if (!source) return
    const out = output(rec)
    if (connect) {
      if (rec.filters.length) {
        source.connect(rec.filters[0])
        for (let i = 1; i < rec.filters.length; i++) after(rec.filters[i - 1]).connect(rec.filters[i])
        after(rec.filters[rec.filters.length - 1]).connect(out)
      } else source.connect(out)
    } else if (rec.filters.length) {
      try { source.disconnect(rec.filters[0]) } catch {}
      for (let i = 1; i < rec.filters.length; i++) {
        try { after(rec.filters[i - 1]).disconnect(rec.filters[i]) } catch {}
      }
      try { after(rec.filters[rec.filters.length - 1]).disconnect(out) } catch {}
    } else {
      try { source.disconnect(out) } catch {}
    }
  }

  function retireSource(rec, ended = false) {
    if (!rec.source) {
      rec.sourceId = 0
      rec.ownedSource = false
      rec.connected = false
      dropSourceBuffer(rec)
      return
    }
    if (rec.connected) chain(rec, false)
    if (rec.ownedSource) {
      rec.source.onended = null
      if (!ended) try { rec.source.stop() } catch {}
      if (rec.sourceId) nodes.delete(rec.sourceId)
    }
    rec.source = null
    rec.sourceId = 0
    rec.ownedSource = false
    rec.connected = false
    dropSourceBuffer(rec)
  }

  // The last node of a voice or of a listener, with its filter.
  function last(kind, id) {
    if (kind === 1) {
      const rec = listeners.get(id)
      return rec && after(rec.filter ?? rec.gain)
    }
    const rec = audios.get(id)
    return rec && tail(rec)
  }

  // last node -> two channels -> split -> one analyser for each channel and domain.
  function tap(kind, id, channel, domain, count) {
    const from = last(kind, id)
    if (!from || channel > 1 || domain > 1) return null
    const context = from.context, key = kind + ':' + id
    let rec = taps.get(key)
    if (!rec) {
      const input = context.createGain(), split = context.createChannelSplitter(2)
      input.channelCount = 2
      input.channelCountMode = 'explicit'
      input.connect(split)
      rec = { input, split, from: null, analysers: [] }
      taps.set(key, rec)
    }
    if (rec.from !== from) {
      try { rec.from?.disconnect(rec.input) } catch {}
      from.connect(rec.input)
      rec.from = from
    }
    let analyser = rec.analysers[channel * 2 + domain]
    if (!analyser) {
      analyser = rec.analysers[channel * 2 + domain] = context.createAnalyser()
      analyser.smoothingTimeConstant = 0
      rec.split.connect(analyser, channel)
    }
    // A spectrum has half as many bins as the FFT has samples.
    const size = 2 ** Math.ceil(Math.log2(Math.min(Math.max(count * (domain + 1), 32), 32768)))
    if (analyser.fftSize !== size) analyser.fftSize = size
    return analyser
  }

  function dropTap(key) {
    const rec = taps.get(key)
    if (!rec) return
    try { rec.from?.disconnect(rec.input) } catch {}
    for (const node of [rec.input, rec.split, ...rec.analysers]) node?.disconnect()
    taps.delete(key)
  }

  function destroyAnalyser(id) {
    const rec = analysers.get(id)
    if (!rec) return
    try { rec.source.disconnect(rec.node) } catch {}
    try { rec.node.disconnect() } catch {}
    nodes.delete(id)
    analysers.delete(id)
  }

  function destroyAudio(id) {
    const rec = audios.get(id)
    if (!rec) return
    retireSource(rec)
    dropTap('2:' + id)
    const attached = []
    for (const [analyserId, analyser] of analysers) if (analyser.audioId === id) attached.push(analyserId)
    for (const analyserId of attached) destroyAnalyser(analyserId)
    if (rec.panner) {
      try { rec.panner.disconnect() } catch {}
      nodes.delete(rec.pannerId)
    }
    try { rec.gain.disconnect() } catch {}
    if (rec.matrix) for (const node of [rec.matrix.input, rec.matrix.split, ...rec.matrix.gains, rec.matrix.merge]) node.disconnect()
    nodes.delete(rec.gainId)
    const bufferId = rec.bufferId
    audios.delete(id)
    releaseBuffer(bufferId)
  }

  // Frees released filters, then closed contexts, that nothing uses any more.
  function sweep() {
    for (const id of releasedFilters) {
      const filter = nodes.get(id)
      if ([...audios.values()].some(rec => rec.source === filter || rec.filters.includes(filter))) continue
      if ([...listeners.values()].some(rec => rec.filterId === id)) continue
      for (const part of filter.parts ?? [filter]) {
        part.stop?.()
        part.disconnect()
      }
      nodes.delete(id)
      releasedFilters.delete(id)
    }
    for (const id of closedContexts) {
      const context = contexts.get(id)
      if ([...nodes.values()].some(node => node.context === context)) continue
      context.close().catch(() => {})
      contexts.delete(id)
      closedContexts.delete(id)
    }
  }

  function destroyListener(id) {
    const rec = listeners.get(id)
    if (!rec) return
    const destination = rec.context.destination
    dropTap('1:' + id)
    if (rec.filter) {
      try { after(rec.filter).disconnect(destination) } catch {}
    }
    for (const audio of audios.values()) {
      if (audio.listenerGainId === rec.gainId) {
        retireSource(audio)
        try { tail(audio).disconnect(rec.gain) } catch {}
      }
    }
    try { rec.gain.disconnect() } catch {}
    nodes.delete(rec.gainId)
    listeners.delete(id)
  }

  function sample() {
    for (const [analyser, request] of asked.values()) {
      const [, , , domain, count] = request
      const data = new Float32Array(domain ? analyser.frequencyBinCount : analyser.fftSize)
      if (domain) analyser.getFloatFrequencyData(data)
      else analyser.getFloatTimeDomainData(data)
      const values = domain ? data.subarray(0, count) : data.subarray(Math.max(data.length - count, 0))
      push(OUTPUT_SAMPLES, [...request.slice(0, 4), values.length, ...new Uint32Array(values.slice().buffer)])
    }
    asked.clear()
    for (const [id, rec] of analysers) {
      const bytes = new Uint8Array(rec.node.frequencyBinCount)
      rec.node.getByteFrequencyData(bytes)
      const payload = [++rec.seq, id, bytes.length]
      for (let i = 0; i < bytes.length; i += 4) {
        payload.push((bytes[i] ?? 0) | ((bytes[i + 1] ?? 0) << 8) | ((bytes[i + 2] ?? 0) << 16) | ((bytes[i + 3] ?? 0) << 24))
      }
      push(5, payload)
    }
  }

  function run(code, words, floats, start) {
    let at = start
    const u = () => words[at++]
    const f = () => floats[at++]
    switch (code) {
      case 85: case 86: case 87:
        microphones ||= capture(push)
        microphones.run(code, words.subarray(start))
        break
      case CONTEXT: {
        const id = u(), sampleRate = u()
        const Ctor = globalThis.AudioContext || globalThis.webkitAudioContext
        const context = new Ctor(sampleRate ? { sampleRate } : undefined)
        contexts.set(id, context)
        if (context.state === 'suspended' && globalThis.navigator?.userActivation?.hasBeenActive) {
          context.resume().catch(() => {})
        }
        break
      }
      case LISTENER: {
        const id = u(), contextId = u(), gainId = u()
        const context = contexts.get(contextId)
        if (!context) break
        const gain = context.createGain()
        gain.connect(context.destination)
        nodes.set(gainId, gain)
        listeners.set(id, { context, contextId, gainId, gain, filterId: 0, filter: null })
        break
      }
      case AUDIO: {
        const id = u(), listenerId = u(), gainId = u(), pannerId = u()
        const listener = listeners.get(listenerId)
        if (!listener) break
        const context = listener.context
        const gain = context.createGain()
        gain.connect(listener.gain)
        nodes.set(gainId, gain)
        let panner = null
        if (pannerId) {
          panner = context.createPanner()
          panner.panningModel = 'HRTF'
          panner.distanceModel = 'inverse'
          panner.refDistance = 1
          panner.maxDistance = 10000
          panner.rolloffFactor = 1
          panner.coneInnerAngle = 360
          panner.coneOuterAngle = 360
          panner.coneOuterGain = 0
          panner.connect(gain)
          nodes.set(pannerId, panner)
        }
        audios.set(id, {
          context, gain, gainId, panner, pannerId, spatial: pannerId !== 0,
          listenerGainId: listener.gainId,
          filters: [], connected: false, source: null, sourceId: 0, ownedSource: false, sourceBufferId: 0,
          progress: 0, startedAt: 0, playbackRate: 1, loop: false, duration: null, bufferDuration: 0,
          bufferId: 0
        })
        break
      }
      case BUFFER: {
        const id = u(), contextId = u(), rate = f(), length = u(), from = u(), count = u()
        const context = contexts.get(contextId)
        if (!context) break
        if (!from) buffers.set(id, { buffer: context.createBuffer(1, Math.max(length, 1), rate), released: false })
        // slice, because Web Audio does not read shared memory.
        buffers.get(id)?.buffer.copyToChannel(floats.slice(at, at + count), 0, from)
        break
      }
      case CHANNEL_BUFFER: {
        const id = u(), contextId = u(), rate = f(), length = u(), from = u(), count = u(), channels = u()
        const context = contexts.get(contextId)
        if (!context) break
        if (!from) buffers.set(id, { buffer: context.createBuffer(channels, Math.max(length / channels, 1), rate), released: false })
        const buffer = buffers.get(id)?.buffer
        if (!buffer) break
        const data = Array.from({ length: channels }, (_, channel) => buffer.getChannelData(channel))
        for (let i = 0; i < count; i++) data[(from + i) % channels][(from + i) / channels | 0] = floats[at + i]
        break
      }
      case MATRIX: {
        const rec = audios.get(u()), values = [f(), f(), f(), f()]
        if (!rec) break
        if (!rec.matrix) matrix(rec, values)
        else values.forEach((value, i) => rec.matrix.gains[i].gain.setTargetAtTime(value, rec.context.currentTime, 0.01))
        break
      }
      case EFFECT: {
        const id = u(), contextId = u(), kind = u()
        const context = contexts.get(contextId)
        if (!context) break
        let values = [], data = null
        if (kind === SHAPER) {
          const count = u()
          // slice, because Web Audio does not read shared memory.
          data = floats.slice(at, at + count)
        } else {
          if (kind === CONVOLVER) data = bufferNode(u())
          values = Array.from({ length: kind === DELAY ? 4 : kind === CHORUS ? 7 : 2 }, f)
        }
        nodes.set(id, effect(context, kind, values, data))
        break
      }
      case EFFECT_SET: {
        const id = u(), field = u(), value = f()
        const node = nodes.get(id)
        for (const param of node?.params?.[field] ?? []) param.setTargetAtTime(value, node.context.currentTime, 0.01)
        break
      }
      case OUTPUT_DATA: {
        const kind = u(), id = u(), channel = u(), domain = u(), count = u()
        const analyser = tap(kind, id, channel, domain, count)
        if (analyser) asked.set([kind, id, channel, domain].join(), [analyser, [kind, id, channel, domain, count]])
        break
      }
      case FILTER: {
        const id = u(), contextId = u(), kind = u(), frequency = f(), q = f()
        const context = contexts.get(contextId)
        if (!context) break
        const filter = context.createBiquadFilter()
        filter.type = FILTER_TYPES[kind] ?? 'lowpass'
        filter.frequency.value = frequency
        filter.Q.value = q
        nodes.set(id, filter)
        break
      }
      case SET_BUFFER: {
        const id = u(), bufferId = u()
        const rec = audios.get(id)
        if (!rec) break
        const old = rec.bufferId
        rec.bufferId = bufferId
        if (old !== bufferId) releaseBuffer(old)
        break
      }
      case PLAY: {
        const id = u(), sourceId = u(), bufferId = u(), delay = f(), offset = f()
        const hasDuration = u(), duration = f(), loop = u() !== 0, loopStart = f(), loopEnd = f()
        const detune = f(), rate = f()
        const rec = audios.get(id)
        if (!rec) break
        retireSource(rec)
        const context = rec.context
        const source = context.createBufferSource()
        const buffer = bufferNode(bufferId)
        if (buffer) source.buffer = buffer
        source.loop = loop
        source.loopStart = loopStart
        source.loopEnd = loopEnd
        const startAt = context.currentTime + delay
        if (buffer) {
          if (hasDuration) source.start(startAt, rec.progress + offset, duration)
          else source.start(startAt, rec.progress + offset)
        } else {
          source.start(startAt)
        }
        source.detune.setTargetAtTime(detune, context.currentTime, 0.01)
        source.playbackRate.setTargetAtTime(rate, context.currentTime, 0.01)
        const seq = ++eventSeq
        source.onended = () => {
          retireSource(rec, true)
          push(6, [seq, id])
        }
        nodes.set(sourceId, source)
        rec.source = source
        rec.sourceId = sourceId
        rec.ownedSource = true
        rec.connected = false // a new source still needs the connect command of play
        rec.startedAt = startAt
        rec.playbackRate = rate
        rec.loop = loop
        rec.duration = hasDuration ? duration : null
        rec.bufferDuration = buffer ? buffer.duration : 0
        if (rec.bufferId !== bufferId) {
          const old = rec.bufferId
          rec.bufferId = bufferId
          releaseBuffer(old)
        }
        rec.sourceBufferId = bufferId
        break
      }
      case PAUSE: {
        const id = u()
        const rec = audios.get(id)
        if (!rec) break
        const context = rec.context
        rec.progress += Math.max(context.currentTime - rec.startedAt, 0) * rec.playbackRate
        if (rec.loop) {
          const total = rec.duration ?? rec.bufferDuration
          if (total > 0) rec.progress %= total
        }
        // play() makes a new source, so this one and its samples can go.
        if (rec.ownedSource) retireSource(rec)
        break
      }
      case STOP: {
        const id = u(), delay = f()
        const rec = audios.get(id)
        if (!rec) break
        rec.progress = 0
        if (!rec.ownedSource) break
        if (delay > 0) {
          // r188 reports no end after stop().
          rec.source.onended = () => retireSource(rec, true)
          rec.source.stop(rec.context.currentTime + delay)
        } else retireSource(rec)
        break
      }
      case CONNECT: {
        const id = u()
        const rec = audios.get(id)
        if (!rec || rec.connected) break
        chain(rec, true)
        rec.connected = true
        break
      }
      case SET_NODE_SOURCE: {
        const id = u(), nodeId = u()
        const rec = audios.get(id)
        if (!rec) break
        if (rec.ownedSource) retireSource(rec)
        rec.sourceId = nodeId
        rec.source = nodes.get(nodeId) ?? null
        rec.ownedSource = false
        rec.connected = false
        break
      }
      case DISCONNECT: {
        const id = u()
        const rec = audios.get(id)
        if (!rec || !rec.connected) break
        chain(rec, false)
        rec.connected = false
        break
      }
      case SET_FILTERS: {
        const id = u(), count = u()
        const filters = []
        for (let i = 0; i < count; i++) {
          const node = nodes.get(u())
          if (node) filters.push(node)
        }
        const rec = audios.get(id)
        if (!rec) break
        const was = rec.connected
        if (was) chain(rec, false)
        rec.filters = filters
        if (was) {
          chain(rec, true)
          rec.connected = true
        }
        break
      }
      case SET_LOOP: {
        const id = u(), loop = u() !== 0
        const rec = audios.get(id)
        if (!rec) break
        rec.loop = loop
        if (rec.source) rec.source.loop = loop
        break
      }
      case SET_DETUNE: {
        const id = u(), value = f()
        const rec = audios.get(id)
        if (rec?.source) rec.source.detune.setTargetAtTime(value, rec.context.currentTime, 0.01)
        break
      }
      case SET_RATE: {
        const id = u(), value = f()
        const rec = audios.get(id)
        if (!rec) break
        rec.playbackRate = value
        if (rec.source) rec.source.playbackRate.setTargetAtTime(value, rec.context.currentTime, 0.01)
        break
      }
      case SET_VOLUME: {
        const id = u(), value = f()
        const rec = audios.get(id)
        if (rec) rec.gain.gain.setTargetAtTime(value, rec.context.currentTime, 0.01)
        break
      }
      case MASTER_VOLUME: {
        const id = u(), value = f()
        const rec = listeners.get(id)
        if (rec) rec.gain.gain.setTargetAtTime(value, rec.context.currentTime, 0.01)
        break
      }
      case LISTENER_FILTER: {
        const id = u(), filterId = u()
        const rec = listeners.get(id)
        if (!rec) break
        const destination = rec.context.destination
        if (rec.filter) {
          try { rec.gain.disconnect(rec.filter) } catch {}
          try { after(rec.filter).disconnect(destination) } catch {}
        } else {
          try { rec.gain.disconnect(destination) } catch {}
        }
        if (filterId) {
          const filter = nodes.get(filterId)
          if (filter) {
            rec.gain.connect(filter)
            after(filter).connect(destination)
            rec.filter = filter
            rec.filterId = filterId
            break
          }
        }
        rec.gain.connect(destination)
        rec.filter = null
        rec.filterId = 0
        break
      }
      case ANALYSER: {
        const id = u(), audioId = u(), fftSize = u()
        const rec = audios.get(audioId)
        if (!rec) break
        const analyser = rec.context.createAnalyser()
        analyser.fftSize = fftSize
        nodes.set(id, analyser)
        const source = output(rec)
        source.connect(analyser)
        analysers.set(id, { node: analyser, seq: 0, audioId, source })
        break
      }
      case DESTROY: {
        const kind = u(), id = u()
        if (kind === 1) destroyListener(id)
        else if (kind === 2) destroyAudio(id)
        else if (kind === 3) destroyAnalyser(id)
        else if (kind === 4) destroyBuffer(id)
        else if (kind === 5 && nodes.has(id)) releasedFilters.add(id)
        else if (kind === 6 && contexts.has(id)) closedContexts.add(id)
        break
      }
      case LISTENER_TRANSFORM: {
        const id = u(), px = f(), py = f(), pz = f(), fx = f(), fy = f(), fz = f()
        const ux = f(), uy = f(), uz = f(), timeDelta = f()
        const rec = listeners.get(id)
        if (!rec) break
        const listener = rec.context.listener
        const end = rec.context.currentTime + Math.max(timeDelta, 0)
        if (listener.positionX) {
          listener.positionX.linearRampToValueAtTime(px, end)
          listener.positionY.linearRampToValueAtTime(py, end)
          listener.positionZ.linearRampToValueAtTime(pz, end)
          listener.forwardX.linearRampToValueAtTime(fx, end)
          listener.forwardY.linearRampToValueAtTime(fy, end)
          listener.forwardZ.linearRampToValueAtTime(fz, end)
          listener.upX.linearRampToValueAtTime(ux, end)
          listener.upY.linearRampToValueAtTime(uy, end)
          listener.upZ.linearRampToValueAtTime(uz, end)
        } else {
          listener.setPosition(px, py, pz)
          listener.setOrientation(fx, fy, fz, ux, uy, uz)
        }
        break
      }
      case PANNER_TRANSFORM: {
        const id = u(), px = f(), py = f(), pz = f(), ox = f(), oy = f(), oz = f(), timeDelta = f()
        const rec = audios.get(id)
        if (!rec?.panner) break
        const panner = rec.panner
        const end = rec.context.currentTime + Math.max(timeDelta, 0)
        if (panner.positionX) {
          panner.positionX.linearRampToValueAtTime(px, end)
          panner.positionY.linearRampToValueAtTime(py, end)
          panner.positionZ.linearRampToValueAtTime(pz, end)
          panner.orientationX.linearRampToValueAtTime(ox, end)
          panner.orientationY.linearRampToValueAtTime(oy, end)
          panner.orientationZ.linearRampToValueAtTime(oz, end)
        } else {
          panner.setPosition(px, py, pz)
          panner.setOrientation(ox, oy, oz)
        }
        break
      }
      case PANNER_SET: {
        const id = u(), field = u()
        const rec = audios.get(id)
        if (!rec?.panner) break
        if (field === 3) {
          rec.panner.distanceModel = DISTANCE[u()] ?? 'inverse'
        } else {
          const value = f()
          if (field === 0) rec.panner.refDistance = value
          else if (field === 1) rec.panner.maxDistance = value
          else if (field === 2) rec.panner.rolloffFactor = value
          else if (field === 4) rec.panner.coneInnerAngle = value
          else if (field === 5) rec.panner.coneOuterAngle = value
          else if (field === 6) rec.panner.coneOuterGain = value
        }
        break
      }
      case ENDED: {
        const id = u()
        const rec = audios.get(id)
        if (rec) rec.progress = 0
        break
      }
    }
    if (releasedFilters.size || closedContexts.size) sweep()
  }
  return {
    run, sample,
    dispose: () => microphones?.dispose(),
    live: () => ({
      contexts: contexts.size, buffers: buffers.size, nodes: nodes.size,
      listeners: listeners.size, audios: audios.size, analysers: analysers.size
    })
  }
}

// Input is independent of the playback graph, including when a permission prompt outlives a capture.
function capture(push) {
  const active = new Map()
  const media = navigator.mediaDevices
  const devices = async () => (await media.enumerateDevices()).filter(d => d.kind === 'audioinput')
  async function list() {
    for (const device of await devices().catch(() => [])) {
      const bytes = new TextEncoder().encode(device.label)
      const words = new Uint32Array(3 + Math.ceil(bytes.length / 4))
      words[2] = bytes.length
      new Uint8Array(words.buffer, 12).set(bytes)
      push(8, words)
    }
    push(8, [])
  }
  function stop(id, event = 2) {
    const entry = active.get(id)
    if (!entry) return
    active.delete(id)
    entry.node?.port.close()
    entry.context?.close()
    entry.stream?.getTracks().forEach(track => track.stop())
    push(9, [id, event, entry.rate])
  }
  async function start(id, rate, name) {
    stop(id)
    const entry = { rate }
    active.set(id, entry)
    const current = () => active.get(id) === entry
    try {
      const audio = { echoCancellation: false, noiseSuppression: false, autoGainControl: false }
      if (name) {
        const device = (await devices()).find(d => d.label === name)
        if (!current()) return
        if (!device) return stop(id, 3)
        audio.deviceId = { exact: device.deviceId }
      }
      const stream = await media.getUserMedia({ audio })
      if (!current()) return stream.getTracks().forEach(track => track.stop())
      entry.stream = stream
      stream.getAudioTracks()[0].onended = () => current() && stop(id)
      const context = entry.context = new AudioContext({ sampleRate: rate })
      await context.audioWorklet.addModule(new URL('./microphone.js', import.meta.url))
      if (!current()) return
      await context.resume()
      if (!current()) return
      const node = entry.node = new AudioWorkletNode(context, 'microphone', {
        numberOfOutputs: 0, channelCount: 1, channelCountMode: 'explicit'
      })
      let offset = 0
      node.port.onmessage = ({ data }) => {
        if (!current()) return
        push(10, [id, offset >>> 0, Math.floor(offset / 2 ** 32), ...new Uint32Array(data.buffer)])
        offset += data.length
      }
      node.onprocessorerror = () => current() && stop(id)
      context.createMediaStreamSource(stream).connect(node)
      push(9, [id, 1, rate])
    } catch {
      if (current()) stop(id, 3)
    }
  }
  return {
    run(code, args) {
      if (code === 85) return list()
      if (code === 87) return stop(args[0])
      const bytes = new Uint8Array(args.buffer, args.byteOffset + 12, args[2])
      start(args[0], args[1], new TextDecoder().decode(bytes.slice()))
    },
    dispose() { for (const id of active.keys()) stop(id) }
  }
}
