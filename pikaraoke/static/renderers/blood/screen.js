// The pointer, cursor and window calls 90 to 99 of src/gpu/window.blood, with their answers in the frame input.
// host/blood/window.blood is the same for the native host.
const POINTER = 90, VISIBLE = 91, PICTURE = 92, SIZE = 93, FULL = 94, POSITION = 95, OPEN = 96, REPORT = 97, RATE = 98, SYNC = 99
const SCHEMES = ['http:', 'https:', 'mailto:']

export function screen(canvas, push) {
  const document = canvas.ownerDocument
  let mode = 0, visible = true, picture = ''
  // The limit of the frames in a second, and the time of the next frame under it.
  let rate = 0, next = 0, alternate = false, skip = false
  const locked = () => document.pointerLockElement === canvas
  const cursor = () => { canvas.style.cursor = visible ? picture : 'none' }
  // A browser gives the lock only after a user action. The request stays until mode 0, so a click also locks again
  // after Escape.
  function lock() {
    if (mode !== 2 || locked()) return
    Promise.resolve(canvas.requestPointerLock()).catch(() => {}) // The next click asks again.
  }
  function url([width, height, x, y], args) {
    if (!width || !height) return ''
    const image = document.createElement('canvas')
    image.width = width
    image.height = height
    // A copy, because an ImageData does not take shared memory.
    const rgba = new Uint8ClampedArray(new Uint8Array(args.buffer, args.byteOffset + 16, width * height * 4))
    image.getContext('2d').putImageData(new ImageData(rgba, width, height), 0, 0)
    return `url(${image.toDataURL()}) ${Math.min(x, width - 1)} ${Math.min(y, height - 1)}, auto`
  }
  const changed = () => push(26, [locked() ? 2 : 0])

  const view = document.defaultView
  // Calls that wait for a click, because a browser allows them only after a user action.
  const waiting = new Map()
  function afterAction(name, call) {
    if (globalThis.navigator?.userActivation?.isActive !== false) call()
    else waiting.set(name, call)
  }
  const click = () => {
    lock()
    for (const call of waiting.values()) call()
    waiting.clear()
  }
  // x, y, width, height, full screen, scale x 1000, then the monitor, its one mode and its name. A browser has no refresh
  // rate and no monitor name, so the last word is an empty text.
  let reporting = false, reported = ''
  // Two boxes let ResizeObserver see each inset change, even at a fixed viewport size.
  let start, end, sizes, buffer, lastInsets = ''
  function probe(x, y) {
    const box = document.createElement('div')
    box.style.cssText = `position:fixed;visibility:hidden;left:0;top:0;width:env(safe-area-inset-${x},0px);height:env(safe-area-inset-${y},0px)`
    document.body.append(box)
    return box
  }
  function safeArea(asked) {
    const a = start.getBoundingClientRect(), b = end.getBoundingClientRect()
    const x = canvas.width / (canvas.clientWidth || 1), y = canvas.height / (canvas.clientHeight || 1)
    const words = [Math.round(a.width * x), Math.round(a.height * y), Math.round(b.width * x), Math.round(b.height * y)]
    if (!asked && words.join() === lastInsets) return
    lastInsets = words.join()
    push(31, words)
  }
  function report(asked) {
    if (!reporting) return
    const scale = view.devicePixelRatio, pixels = value => Math.round(value * scale) >>> 0
    const monitor = [pixels(view.screen.width), pixels(view.screen.height), 0]
    const words = [view.screenX >>> 0, view.screenY >>> 0, pixels(view.innerWidth), pixels(view.innerHeight),
      document.fullscreenElement ? 1 : 0, Math.round(scale * 1000), ...monitor, 1, ...monitor, 0]
    if (!asked && words.join() === reported) return
    reported = words.join()
    push(29, words)
  }
  const resized = () => report(false)

  canvas.addEventListener('click', click)
  document.addEventListener('pointerlockchange', changed)
  document.addEventListener('fullscreenchange', resized)
  view.addEventListener('resize', resized)

  return {
    // args: the words of one command, without its head.
    run(code, args) {
      switch (code) {
        case POINTER:
          mode = args[0]
          if (mode === 2) {
            if (globalThis.navigator?.userActivation?.isActive !== false) lock()
          } else if (locked()) document.exitPointerLock()
          else push(26, [0]) // A browser cannot confine the pointer, so mode 1 is free here.
          break
        case VISIBLE:
          visible = args[0] !== 0
          cursor()
          break
        case PICTURE:
          picture = url(args, args)
          cursor()
          break
        case SIZE: {
          const scale = view.devicePixelRatio
          view.resizeTo(args[0] / scale + view.outerWidth - view.innerWidth, args[1] / scale + view.outerHeight - view.innerHeight)
          break
        }
        case FULL:
          if (args[0]) afterAction('full', () => document.documentElement.requestFullscreen().catch(() => {}))
          else {
            waiting.delete('full')
            if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
          }
          break
        case POSITION:
          view.moveTo((args[0] | 0) / view.devicePixelRatio, (args[1] | 0) / view.devicePixelRatio)
          break
        case OPEN: {
          // slice, because TextDecoder does not take shared memory.
          const address = new TextDecoder().decode(new Uint8Array(args.buffer, args.byteOffset + 4, args[0]).slice())
          if (URL.canParse(address) && SCHEMES.includes(new URL(address).protocol)) {
            afterAction('open ' + address, () => view.open(address, '_blank', 'noopener'))
          } else console.warn('threeblood: openURL takes http, https and mailto, not ' + address)
          break
        }
        case REPORT:
          if (!reporting) {
            reporting = true
            start = probe('left', 'top')
            end = probe('right', 'bottom')
            sizes = new view.ResizeObserver(() => safeArea(false))
            for (const box of [start, end, canvas]) sizes.observe(box)
            buffer = new view.MutationObserver(() => safeArea(false))
            buffer.observe(canvas, { attributeFilter: ['width', 'height'] })
          }
          report(true)
          safeArea(true)
          break
        case SYNC:
          alternate = args[0] === 2
          skip = false
          break
        case RATE:
          rate = args[0] | 0
          break
      }
    },
    // False for an animation frame that the limit skips. 2 ms early counts, because display times are not exact.
    due(time) {
      if (alternate) {
        skip = !skip
        if (skip) return false
      }
      if (rate <= 0) return true
      if (time < next - 2) return false
      next = Math.max(next + 1000 / rate, time)
      return true
    },
    dispose() {
      sizes?.disconnect()
      buffer?.disconnect()
      start?.remove()
      end?.remove()
      mode = 0
      waiting.clear()
      canvas.removeEventListener('click', click)
      document.removeEventListener('pointerlockchange', changed)
      document.removeEventListener('fullscreenchange', resized)
      view.removeEventListener('resize', resized)
    }
  }
}
