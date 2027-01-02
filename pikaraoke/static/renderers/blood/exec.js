// Runs the command streams that src/gpu/ writes. The stream layout is in src/gpu/stream.blood and the
// arguments of each code are in src/gpu/commands.blood. This file holds no scene, material or light logic.
import { dfg } from './dfg.js'
import { audio } from './audio.js'
import { screen } from './screen.js'
const decoder = new TextDecoder()
const DFG_VIEW = 0xfffffffe, DFG_SAMPLER = 0xffffffff
const SHADER = 1, VALIDATION = 2, LOST = 3, READ = 4
const KIND = { [SHADER]: 'shader error', [VALIDATION]: 'validation error', [LOST]: 'device lost' }

// memory: the WebAssembly.Memory of the app, or a packet of the worker. push(kind, words): adds a record to the next frame input.
// show(text): tells the user about an error. deliver(id, address, bytes): gives the bytes of a read to the app.
export function executor(device, canvas, memory, push, show,
  // The memory can have a new buffer after it grew. The address stays.
  deliver = (id, address, data) => {
    new Uint8Array(memory.buffer).set(data, address)
    push(READ, [id])
  }, onRequest) {
  const format = navigator.gpu.getPreferredCanvasFormat()
  // 0 is no object. 1 to 3 are the texture of the current canvas, its view and its sRGB view.
  const objects = [undefined, undefined, undefined, undefined]
  // The canvases of the frames: 1 is the page canvas, and the host makes an offscreen canvas for each other id.
  const surfaces = new Map()
  function surface(id) {
    let found = surfaces.get(id)
    if (!found) {
      found = { element: id === 1 ? canvas : new OffscreenCanvas(1, 1), context: null, width: 0, height: 0, texture: undefined, views: [] }
      surfaces.set(id, found)
    }
    return found
  }
  function contextOf(s) {
    if (s.context) return s.context
    s.context = s.element.getContext('webgpu')
    s.context.configure({
      device, format, viewFormats: [format + '-srgb'], alphaMode: 'premultiplied',
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC | GPUTextureUsage.COPY_DST
    })
    return s.context
  }
  const page = surface(1)
  contextOf(page)
  // The canvas that the canvas views and the canvas texture (1) are of.
  let drawn = page
  const sound = audio(push)
  // Made at the first call of src/gpu/window.blood.
  let display
  let dfgTexture, dfgView, dfgSampler
  const lut = dfg(device).then(made => { dfgTexture = made.texture; dfgView = made.view; dfgSampler = made.sampler })
  const reported = new Set()
  let pending = [], reads = [], lost = false
  // The objects that the current frame destroys. The app can free the target of their reads at once.
  let dying = new Set()
  let bytes, words, floats, at = 0
  let encoder, pass, visible, skip
  // The object that the current command found last. An error without a label belongs to it.
  let current = 0
  // One bit for each failed pipeline, group, vertex buffer and index buffer in use. Draws wait until it is 0.
  let broken = 0
  // The objects that the current create call uses.
  let needs
  // A failed object is null. The app got its error, so commands that need it stop without a second one.
  const FAILED = Error('failed object')

  // ---------- errors ----------
  function report(kind, id, message) {
    // An invalid object fails again in each frame. One report is enough.
    const key = kind + ' ' + id
    if (reported.has(key)) return
    reported.add(key)
    const text = message.slice(0, 1000), data = new TextEncoder().encode(text)
    const record = new Uint32Array(2 + Math.ceil(data.length / 4))
    record[0] = id
    record[1] = data.length
    new Uint8Array(record.buffer, 8).set(data)
    push(kind, record)
    show(`WebGPU ${KIND[kind]}, object ${id}: ${text}`)
  }
  // Labels are "#id", and the browser puts them in its messages.
  function fault(error) { report(VALIDATION, +(/"#(\d+)"/.exec(error.message)?.[1] ?? 0), error.message) }
  device.lost.then(info => {
    if (lost) return
    lost = true
    report(LOST, 0, info.message || info.reason)
  })
  const get = id => {
    current = id
    needs?.push(id)
    if (id === DFG_VIEW) return dfgView
    if (id === DFG_SAMPLER) return dfgSampler
    const object = objects[id]
    if (object === undefined) throw Error(`Unknown GPU object ${id}`)
    if (object === null) throw FAILED
    return object
  }

  // ---------- arguments ----------
  const u = () => words[at++]
  const f = () => floats[at++]
  const i = () => words[at++] | 0
  const flag = () => words[at++] !== 0
  function text() {
    const count = u(), start = at * 4
    at += (count + 3) >> 2
    // A decoder refuses shared memory, so this is a copy.
    return decoder.decode(bytes.slice(start, start + count))
  }
  const maybe = value => value || undefined
  const name = () => {
    const value = text()
    return value === 'canvas' ? format : value === 'canvas-srgb' ? format + '-srgb' : maybe(value)
  }
  const address = () => u() + u() * 2 ** 32
  const list = read => Array.from({ length: u() }, read)
  const layouts = label => {
    const bindGroupLayouts = list(() => get(u()))
    return device.createPipelineLayout({ label, bindGroupLayouts })
  }
  const place = () => ({ texture: texture(u()), mipLevel: u(), origin: { x: u(), y: u(), z: u() } })
  const size = () => ({ width: u(), height: u(), depthOrArrayLayers: u() })

  // The canvas has a new texture in each frame, and none while it has no size.
  function texture(id) {
    if (id !== 1) return get(id)
    if (!visible) return undefined
    if (!drawn.texture) drawn.texture = contextOf(drawn).getCurrentTexture()
    return drawn.texture
  }
  function view(id) {
    if (!id) return undefined
    if (id > 3) return get(id)
    return drawn.views[id] ??= texture(1).createView({ label: '#' + id, format: id === 3 ? format + '-srgb' : format })
  }

  // ---------- create ----------
  const create = {
    1: label => device.createBuffer({ label, size: u(), usage: u() }),
    2: label => device.createTexture({
      label, size: size(), mipLevelCount: u(), sampleCount: u(), usage: u(), dimension: text(), format: name()
    }),
    3: label => get(u()).createView({
      label, baseMipLevel: u(), mipLevelCount: maybe(u()), baseArrayLayer: u(), arrayLayerCount: maybe(u()),
      dimension: maybe(text()), format: name(), aspect: text()
    }),
    4: label => device.createSampler({
      label, maxAnisotropy: u(), lodMinClamp: f(), lodMaxClamp: f(), addressModeU: text(), addressModeV: text(),
      addressModeW: text(), magFilter: text(), minFilter: text(), mipmapFilter: text(), compare: maybe(text())
    }),
    5: label => device.createBindGroupLayout({ label, entries: list(() => {
      const entry = { binding: u(), visibility: u() }, kind = u(), multisampled = flag()
      const type = text(), format = name(), viewDimension = maybe(text())
      if (kind === 0) entry.buffer = { type }
      else if (kind === 1) entry.sampler = { type }
      else if (kind === 2) entry.texture = { sampleType: type, viewDimension, multisampled }
      else entry.storageTexture = { access: type, format, viewDimension }
      return entry
    }) }),
    6: label => device.createBindGroup({ label, layout: get(u()), entries: list(() => {
      const binding = u(), object = get(u()), offset = u(), size = maybe(u())
      return { binding, resource: object instanceof GPUBuffer ? { buffer: object, offset, size } : object }
    }) }),
    7: label => device.createShaderModule({ label, code: text() }),
    8: label => {
      const layout = layouts(label)
      const buffers = list(() => ({ arrayStride: u(), stepMode: flag() ? 'instance' : 'vertex', attributes: [] }))
      list(() => buffers[u()].attributes.push({ shaderLocation: u(), offset: u(), format: text() }))
      const component = () => ({ srcFactor: text(), dstFactor: text(), operation: text() })
      const targets = list(() => ({
        format: name(), writeMask: u(), blend: flag() ? { color: component(), alpha: component() } : undefined
      }))
      const vertex = { module: get(u()), buffers }, fragment = u()
      const descriptor = {
        label, layout, vertex, fragment: fragment ? { module: get(fragment), targets } : undefined,
        primitive: { topology: text(), stripIndexFormat: maybe(text()), frontFace: text(), cullMode: text() },
        multisample: { count: u(), alphaToCoverageEnabled: flag() }
      }
      const depth = { format: name(), depthWriteEnabled: flag(), depthCompare: text() }
      const stencil = { compare: text(), failOp: text(), depthFailOp: text(), passOp: text() }
      Object.assign(depth, {
        stencilFront: stencil, stencilBack: stencil, stencilReadMask: u(), stencilWriteMask: u(),
        depthBias: i(), depthBiasSlopeScale: f(), depthBiasClamp: f()
      })
      if (depth.format) descriptor.depthStencil = depth
      return device.createRenderPipelineAsync(descriptor)
    },
    9: label => {
      const module = get(u())
      return device.createComputePipelineAsync({ label, compute: { module }, layout: layouts(label) })
    },
    // Without timestamps in the device the set is an empty object: its passes run, and their times stay 0.
    10: label => {
      const type = flag() ? 'timestamp' : 'occlusion', count = u()
      return type === 'timestamp' && !device.features.has('timestamp-query') ? {} : device.createQuerySet({ label, type, count })
    }
  }
  function runCreates(end) {
    while (at < end) {
      const head = words[at++], code = head & 255, next = at - 1 + (head >>> 8), id = u()
      if (!create[code] || next <= at) throw Error('Invalid create command ' + code)
      const kind = code === 7 ? SHADER : VALIDATION
      for (let kind = SHADER; kind <= VALIDATION; kind++) reported.delete(kind + ' ' + id)
      needs = []
      let object = null
      device.pushErrorScope('validation')
      // Wrong text values throw. Other errors go to the scope.
      try { object = create[code]('#' + id) } catch (error) { if (error !== FAILED) report(kind, id, error.message) }
      const scope = device.popErrorScope().catch(() => null)
      if (object && at !== next) throw Error('Invalid create command ' + code)
      at = next
      objects[id] = object
      // A pipeline is a promise here. It gives the pipeline or its error.
      if (object) pending.push({ id, kind, needs, scope, made: code !== 8 && code !== 9 ? object : object.then(pipeline => pipeline, error => error) })
    }
    needs = undefined
  }
  // Waits for the answers of the GPU, so that no command uses an object that the GPU refused.
  async function settle(creates) {
    for (const { id, kind, needs, scope, made } of creates) {
      const error = await scope, object = await made
      const failure = error ?? (object instanceof Error ? object : null)
      const blocked = needs.some(id => objects[id] === null)
      if (failure && !blocked) report(kind, id, failure.message)
      objects[id] = failure || blocked ? null : object
    }
  }

  // ---------- commands ----------
  const commands = () => encoder ??= device.createCommandEncoder()
  function submit() {
    // A refused submit copies nothing, so its reads must not reach the app.
    if (reads.length) device.pushErrorScope('validation')
    if (encoder) device.queue.submit([encoder.finish()])
    encoder = undefined
    if (!reads.length) return
    const refused = device.popErrorScope()
    refused.then(error => { if (error) fault(error) }, () => {})
    for (const read of reads) finishRead(read, refused)
    reads = []
  }
  function finishRead({ id, source, buffer, size, target }, refused) {
    Promise.all([refused, buffer.mapAsync(GPUMapMode.READ)]).then(([error]) => {
      if (error || dying.has(id) || objects[id] !== source) return // The app destroyed the buffer.
      deliver(id, target, new Uint8Array(buffer.getMappedRange()).slice())
    }, () => {}).finally(() => buffer.destroy())
  }
  const load = ops => ops & 1 ? 'load' : 'clear', store = ops => ops & 2 ? 'discard' : 'store'
  const draws = () => !skip && !broken
  const times = () => {
    const id = u(), index = u(), querySet = id ? get(id) : undefined
    return querySet instanceof GPUQuerySet ? { querySet, beginningOfPassWriteIndex: index, endOfPassWriteIndex: index + 1 } : undefined
  }
  const run = {
    16() { // A write lands before the commands of its submit, so earlier passes must go first.
      const buffer = get(u()), offset = u(), source = address(), count = u()
      if (encoder) submit()
      if (count) device.queue.writeBuffer(buffer, offset, bytes, source, count)
    },
    17() {
      const target = place(), extent = size(), source = address(), count = u()
      if (encoder) submit()
      // Only the bytes of the app, so that a short source is an error and not a read past its end.
      device.queue.writeTexture(target, bytes.subarray(source, source + count), { bytesPerRow: maybe(u()), rowsPerImage: maybe(u()) }, extent)
    },
    18() {
      const depth = u(), depthOps = u(), depthClearValue = f(), stencil = flag(), stencilOps = u(), stencilClearValue = u()
      const count = u(), colorAttachments = []
      skip = false
      for (let n = 0; n < count; n++, at += 7) {
        const [color, resolve, ops] = [words[at], words[at + 1], words[at + 2]]
        if (!visible && ((color > 0 && color < 4) || (resolve > 0 && resolve < 4))) { skip = true; continue }
        if (skip) continue
        colorAttachments.push({
          view: view(color), depthSlice: ops >>> 8 ? (ops >>> 8) - 1 : undefined, resolveTarget: view(resolve), loadOp: load(ops), storeOp: store(ops),
          clearValue: { r: floats[at + 3], g: floats[at + 4], b: floats[at + 5], a: floats[at + 6] }
        })
      }
      broken = 1
      if (skip) return
      const depthStencilAttachment = depth ? { view: view(depth), depthClearValue, depthLoadOp: load(depthOps), depthStoreOp: store(depthOps) } : undefined
      if (depth && stencil) Object.assign(depthStencilAttachment, { stencilClearValue, stencilLoadOp: load(stencilOps), stencilStoreOp: store(stencilOps) })
      const queries = u()
      pass = commands().beginRenderPass({ colorAttachments, depthStencilAttachment, occlusionQuerySet: queries ? get(queries) : undefined, timestampWrites: times() })
    },
    19() { skip = false; broken = 1; const timestampWrites = times(); pass = commands().beginComputePass({ timestampWrites }) },
    20() { if (!skip) pass.end(); skip = false; pass = undefined },
    21() { const pipeline = get(u()); if (!skip) pass.setPipeline(pipeline) },
    22() { const index = u(), group = get(u()); if (!skip) pass.setBindGroup(index, group) },
    23() { const slot = u(), buffer = get(u()), offset = u(); if (!skip) pass.setVertexBuffer(slot, buffer, offset) },
    24() { const buffer = get(u()), wide = flag(), offset = u(); if (!skip) pass.setIndexBuffer(buffer, wide ? 'uint32' : 'uint16', offset) },
    25() { if (!skip) pass.setViewport(f(), f(), f(), f(), f(), f()) },
    26() { if (!skip) pass.setScissorRect(u(), u(), u(), u()) },
    27() { if (!skip) pass.setStencilReference(u()) },
    28() { if (!skip) pass.setBlendConstant({ r: f(), g: f(), b: f(), a: f() }) },
    29() { if (draws()) pass.draw(u(), u(), u(), u()) },
    30() { if (draws()) pass.drawIndexed(u(), u(), u(), i(), u()) },
    31() { const buffer = get(u()); if (draws()) pass.drawIndirect(buffer, u()) },
    32() { const buffer = get(u()); if (draws()) pass.drawIndexedIndirect(buffer, u()) },
    33() { const buffer = get(u()); if (draws()) pass.dispatchWorkgroupsIndirect(buffer, u()) },
    34() { if (draws()) pass.dispatchWorkgroups(u(), u(), u()) },
    35() { commands().copyBufferToBuffer(get(u()), u(), get(u()), u(), u()) },
    36() { const from = texels(), to = place(); if (to.texture) commands().copyBufferToTexture(from, to, size()) },
    37() { const to = texels(), from = place(); if (from.texture) commands().copyTextureToBuffer(from, to, size()) },
    38() { const from = place(), to = place(); if (from.texture && to.texture) commands().copyTextureToTexture(from, to, size()) },
    39() {
      const id = u(), source = get(id), offset = u(), size = u(), target = address()
      if (!(source.usage & GPUBufferUsage.COPY_SRC)) throw Error('A buffer needs COPY_SRC for a read')
      if (offset % 4 || size % 4 || offset + size > source.size) throw Error(`Cannot read ${size} bytes at ${offset} of a buffer of ${source.size} bytes`)
      const buffer = device.createBuffer({ label: '#' + id, size, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ })
      commands().copyBufferToBuffer(source, offset, buffer, 0, size)
      reads.push({ id, source, buffer, size, target })
    },
    65() { const source = address(), words = u(); if (onRequest) onRequest(source, words) },
    66() { if (!skip) pass.beginOcclusionQuery(u()) },
    67() { if (!skip) pass.endOcclusionQuery() },
    68() {
      const set = get(u()), first = u(), count = u(), buffer = get(u()), offset = u()
      if (set instanceof GPUQuerySet) commands().resolveQuerySet(set, first, count, buffer, offset)
    },
    70() {
      const id = u(), width = u(), height = u()
      u(); u()
      const s = surface(id)
      // The page canvas is sized by the frame header. A new id has a canvas of its own.
      if (id !== 1) {
        if (s.element.width !== width || s.element.height !== height) {
          s.element.width = width
          s.element.height = height
        }
        s.width = width
        s.height = height
      }
      drawn = s
      visible = s.width > 0 && s.height > 0
    }
  }
  const texels = () => ({ buffer: get(u()), offset: u(), bytesPerRow: maybe(u()), rowsPerImage: maybe(u()) })

  function runCommands(start, count) {
    for (at = start; at < start + count;) {
      const head = words[at], next = at + (head >>> 8), command = run[head & 255]
      const code = head & 255
      if (code >= 40 && code <= 64 || code >= 80 && code <= 89) {
        if (next <= at) throw Error('Invalid audio command ' + code)
        sound.run(code, words, floats, at + 1)
        at = next
        continue
      }
      if (code >= 90 && code <= 99) {
        if (next <= at) throw Error('Invalid window command ' + code)
        display ||= screen(canvas, push)
        display.run(code, words.subarray(at + 1, next))
        at = next
        continue
      }
      if (!command || next === at) throw Error('Invalid GPU command ' + code)
      const bit = code === 21 ? 1 : code === 22 ? 2 << words[at + 1] : code === 23 ? 512 << words[at + 1] : code === 24 ? 1 << 30 : 0
      at++
      current = 0
      try {
        command()
        broken &= ~bit
      } catch (error) {
        if (error !== FAILED) report(VALIDATION, current, error.message)
        broken |= bit
        if (code === 18 || code === 19) skip = true
      }
      at = next
    }
    submit()
  }

  // Runs one frame from its header. Returns a promise only when the frame creates objects or the lookup table still loads.
  function execute(header) {
    if (!dfgView) return lut.then(() => execute(header))
    if (lost) return
    if (bytes?.buffer !== memory.buffer) {
      bytes = new Uint8Array(memory.buffer)
      words = new Uint32Array(memory.buffer)
      floats = new Float32Array(memory.buffer)
    }
    const [, , width, height, cssWidth, cssHeight, , createAt, , creates, commandAt, , count, destroyAt, , destroys] = header
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width
      canvas.height = height
      canvas.style.width = cssWidth + 'px'
      canvas.style.height = cssHeight + 'px'
    }
    page.width = width
    page.height = height
    drawn = page
    visible = width > 0 && height > 0
    dying = new Set(words.subarray(destroyAt >>> 2, (destroyAt >>> 2) + destroys))
    at = createAt >>> 2
    runCreates(at + creates)
    const finish = () => {
      runCommands(commandAt >>> 2, count)
      for (const s of surfaces.values()) { s.texture = undefined; s.views = [] }
      for (let n = destroyAt >>> 2; n < (destroyAt >>> 2) + destroys; n++) {
        const id = words[n], object = objects[id]
        if (object === undefined) throw Error(`Unknown GPU object ${id}`)
        object?.destroy?.() // null when the GPU refused it
        objects[id] = undefined
      }
      sound.sample()
    }
    if (!pending.length) return finish()
    const made = pending
    pending = []
    return settle(made).then(() => { if (!lost) finish() })
  }
  return {
    execute, fault,
    lost: () => lost,
    // False for an animation frame that targetFrameRate skips.
    due: time => !display || display.due(time),
    // Objects that exist now, without the canvas.
    live: () => objects.reduce((n, object) => n + (object !== undefined), 0),
    // The canvas of a surface: 1 is the page canvas, other ids are offscreen canvases made for the app.
    canvas: id => id === 1 ? canvas : surfaces.get(id)?.element,
    dispose() {
      lost = true
      display?.dispose()
      sound.dispose()
      for (const object of objects) object?.destroy?.()
      dfgTexture?.destroy()
      objects.length = 0
      for (const s of surfaces.values()) s.context?.unconfigure()
      surfaces.clear()
    }
  }
}
