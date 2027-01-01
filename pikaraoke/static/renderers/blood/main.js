import {frame,due,error as reportError} from '../probe.js'
import { FEATURES, featureBits, open } from './app.js'
import { executor } from './exec.js'
import { input } from './input.js'
import { adapterRecord } from './adapter.js'
import { assets } from './assets/index.js'

const params = new URLSearchParams(location.search)
const close = params.get('view') === 'close' ? 1 : 0
const canvas = document.querySelector('canvas')
let device, described, fallback, stopped = false, resized = false

function fail(error) {
  stopped = true
  reportError(error.message)
}
// The app also gets the errors of the executor, with its next frame input.
function show(text) {
  reportError(text)
  console.warn(text)
}
async function openDevice() {
  const adapter = await navigator.gpu?.requestAdapter()
  // r188 also asks for all features that the adapter has.
  const requiredFeatures = FEATURES.filter(name => adapter?.features.has(name))
  device = await adapter?.requestDevice({ requiredFeatures }).catch(() => null)
  if (!device) throw Error('WebGPU unavailable. Enable hardware acceleration in a WebGPU browser.')
  fallback = adapter.info?.isFallbackAdapter ?? adapter.isFallbackAdapter ?? false
  device.lost.then(() => { if (!stopped) reportError("lost") })
  described = adapterRecord(adapter, device)
  addEventListener('resize', () => { resized = true })
}

async function start() {
  await openDevice()
  const app = await open(innerWidth, innerHeight, close, performance.now(), featureBits(device))
  if (app.stress) window.stress = app.stress
  app.push(30, described)
  const loader = assets(app.push, app.memory, device)
  const exec = executor(device, canvas, app.memory, app.push, show, undefined, loader.request)
  device.onuncapturederror = event => exec.fault(event.error)
  const events = input(canvas, app.push)
  addEventListener('pagehide', event => {
    if (event.persisted) return
    stopped = true
    app.dispose()
    exec.dispose()
    device.destroy()
  })
  async function tick(time) {
    if (stopped) return
    if (!due(time) || !exec.due(time)) return requestAnimationFrame(tick)
    try {
      if (resized) app.resize(innerWidth, innerHeight)
      resized = false
      const lost = exec.lost()
      events.poll()
      const header = app.frame(time)
      // The app saw the device loss in this frame. It cannot draw again.
      if (lost) { stopped = true; reportError("lost"); return }
      const waiting = exec.execute(header)
      if (waiting) await waiting
      if (!await frame(device,fallback)) return
    } catch (error) {
      return stopped || fail(error)
    }
    if (!stopped) requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)
}

start().catch(e=>reportError(e.message))
