// One explicit mono input, no outputs. The context resamples to the requested rate.
registerProcessor('microphone', class extends AudioWorkletProcessor {
  process([input]) {
    if (input.length) this.port.postMessage(input[0])
    return true
  }
})
