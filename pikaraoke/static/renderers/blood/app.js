// Loads the Blood app and runs its frames. The page and the worker use it.
import { named } from './trap.js'

const capacity = 1 << 18
// The bytes of files and pictures that go into one frame.
const FILES = 1 << 26
const INPUT_MARK = 0x4e494254 // src/gpu/stream.blood

// The files of the stress scene: a count, then the length and the bytes of each file, in steps of 4 bytes.
async function pack(wasm) {
  const names = await fetch('./assets.json').then(r => {
    if (!r.ok) throw Error('Missing assets.json')
    return r.json()
  })
  const files = await Promise.all(names.map(async name => {
    const response = await fetch('./assets/' + name)
    if (!response.ok) throw Error('Missing asset ' + name)
    return new Uint8Array(await response.arrayBuffer())
  }))
  let bytes = 4
  for (const file of files) bytes += 4 + ((file.length + 3) & ~3)
  const pointer = wasm.blood_alloc(bytes, 16) >>> 0
  if (!pointer) throw Error('Asset allocation failed')
  const view = new DataView(wasm.memory.buffer, pointer, bytes)
  view.setUint32(0, files.length, true)
  let at = 4
  for (const file of files) {
    view.setUint32(at, file.length, true)
    at += 4
    new Uint8Array(wasm.memory.buffer, pointer + at, file.length).set(file)
    at += (file.length + 3) & ~3
  }
  return [pointer, bytes]
}

// `time` is now on the clock of the frame times.
// The names have the order of FEATURES in src/render/renderer.blood.
export const FEATURES = ['depth-clip-control', 'depth32float-stencil8', 'texture-compression-bc', 'texture-compression-bc-sliced-3d', 'texture-compression-etc2',
  'texture-compression-astc', 'texture-compression-astc-sliced-3d', 'timestamp-query', 'indirect-first-instance', 'shader-f16', 'rg11b10ufloat-renderable', 'bgra8unorm-storage',
  'float32-filterable', 'float32-blendable', 'clip-distances', 'dual-source-blending', 'subgroups', 'core-features-and-limits', 'texture-formats-tier1', 'texture-formats-tier2']
export const featureBits = device => FEATURES.reduce((bits, name, i) => device.features.has(name) ? bits | 1 << i : bits, 0)
export async function open(width, height, close, time, features = 0) {
  const response = await fetch('./app.wasm')
  if (!response.ok) throw Error('Missing scene module')
  const module = WebAssembly.compileStreaming && response.headers.get("content-type") === "application/wasm"
    ? await WebAssembly.compileStreaming(response)
    : await WebAssembly.compile(await response.arrayBuffer())
  if (WebAssembly.Module.imports(module).length) throw Error('Unexpected Wasm import')
  const wasm = named((await WebAssembly.instantiate(module)).exports)
  wasm.__wasm_call_ctors()
  const seed = crypto.getRandomValues(new Uint32Array(4))
  wasm.seed_math(seed[0], seed[1], seed[2], seed[3])
  wasm.device_features?.(features)
  const output = wasm.blood_alloc(capacity * 4, 16) >>> 0
  if (!output) throw Error('Frame allocation failed')
  let app, stress
  if (typeof wasm.report === 'function') {
    const [pointer, bytes] = await pack(wasm)
    app = wasm.start(width, height, pointer, bytes, close)
    wasm.blood_free(pointer, bytes)
    if (!app) throw Error('Stress scene initialization failed')
    const at = wasm.blood_alloc(24, 16) >>> 0
    if (!at) throw Error('Report allocation failed')
    if (wasm.report(app, at, 6) !== 6) throw Error('Invalid stress report')
    const [trees, rocks, houses, props, crowd, randomState] = new Uint32Array(wasm.memory.buffer, at, 6)
    stress = { built: { trees, rocks, houses, props, crowd }, randomState }
    wasm.blood_free(at, 24)
  } else app = wasm.start(width, height, time)

  let words, records = []
  const views = () => {
    if (words?.buffer !== wasm.memory.buffer) words = new Uint32Array(wasm.memory.buffer, output, capacity)
    return words
  }
  return {
    memory: wasm.memory, stress,
    // bytes: a file or a picture of src/loaders/image.blood. The record gets its address.
    push(kind, payload, bytes) { records.push({ words: Uint32Array.of(kind, payload.length + (bytes ? 4 : 2), ...payload), bytes }) },
    resize(width, height) { wasm.resize(app, width, height) },
    // Runs the app and returns the frame header. The output buffer carries the input into the frame call, so a frame
    // stays one host call.
    frame(time) {
      const given = []
      if (records.length) {
        let at = 2, sent = 0, size = 0
        for (; sent < records.length; sent++) {
          const { words, bytes } = records[sent]
          size += bytes?.length ?? 0
          if (at + words[1] > capacity || given.length && size > FILES) break
          let pointer = 0
          if (bytes?.length) {
            pointer = wasm.blood_alloc(bytes.length, 16) >>> 0
            if (!pointer) throw Error('File allocation failed')
            new Uint8Array(wasm.memory.buffer).set(bytes, pointer)
            given.push([pointer, bytes.length])
          }
          const input = views()
          input.set(words, at)
          if (bytes) input.set([pointer, 0], at + words.length)
          at += words[1]
        }
        const input = views()
        input[0] = INPUT_MARK
        input[1] = at
        records = records.slice(sent)
      }
      const count = wasm.frame(app, time, output, capacity)
      for (const [pointer, length] of given) wasm.blood_free(pointer, length)
      const header = views().subarray(0, count)
      if (count !== 16 || header[0] !== 4) throw Error('Invalid frame')
      return header
    },
    dispose() {
      wasm.dispose(app)
      wasm.blood_free(output, capacity * 4)
    }
  }
}
