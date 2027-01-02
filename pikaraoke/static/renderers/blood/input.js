// Keyboard, pointer and wheel events for the next frame input. host/blood/input.blood sends the
// same records from SDL. This module owns kinds 16 to 31, see src/gpu/stream.blood.
//   16 element box: 1, left, top, width, height, clientWidth, clientHeight
//   17 pointerdown, 18 pointermove, 19 pointerup, 20 pointercancel:
//      pointerId, pointerType (0 mouse, 1 pen, 2 touch), button, modifiers, clientX, clientY, pageX, pageY
//   21 wheel: modifiers, deltaMode, deltaX, deltaY, deltaZ, clientX, clientY
//   22 keydown, 23 keyup: modifiers, repeat, code, key
//   24 contextmenu: modifiers, clientX, clientY
//   25 movement of a locked or confined pointer: movementX, movementY
//   27 focus: 0 for a blur, 1 when the focus comes back. An app starts with the focus. Each held key and button gives
//      its release before the blur.
//   28 gamepad, after each change: index, connected, standard layout, axis count, button count, pressed bits, axes,
//      button values, name. The standard layout is the one of the Gamepad API.
const view = new DataView(new ArrayBuffer(8))
export function real(value) {
  view.setFloat64(0, value, true)
  return [view.getUint32(0, true), view.getUint32(4, true)]
}
export function textWords(text) {
  const bytes = new TextEncoder().encode(text)
  const words = [bytes.length]
  for (let i = 0; i < bytes.length; i += 4) {
    let word = 0
    for (let j = 0; j < 4 && i + j < bytes.length; j++) word |= bytes[i + j] << (j * 8)
    words.push(word >>> 0)
  }
  return words
}
function modifiers(event) {
  return (event.ctrlKey ? 1 : 0) | (event.shiftKey ? 2 : 0) | (event.altKey ? 4 : 0) | (event.metaKey ? 8 : 0)
}
function pointerType(event) {
  return event.pointerType === 'touch' ? 2 : event.pointerType === 'pen' ? 1 : 0
}
function page(value, client, scroll) {
  return typeof value === 'number' && !Number.isNaN(value) ? value : client + scroll
}
function pointerWords(event) {
  const x = event.clientX || 0, y = event.clientY || 0
  const pageX = page(event.pageX, x, event.view?.scrollX || 0)
  const pageY = page(event.pageY, y, event.view?.scrollY || 0)
  return [
    (event.pointerId ?? 1) >>> 0,
    pointerType(event),
    (event.button ?? -1) >>> 0,
    modifiers(event),
    ...real(x), ...real(y), ...real(pageX), ...real(pageY),
  ]
}
function touchWords(event, touch, button, scrollX, scrollY) {
  const x = touch.clientX || 0, y = touch.clientY || 0
  return [
    (touch.identifier ?? 1) >>> 0,
    2,
    (button ?? 0) >>> 0,
    modifiers(event),
    ...real(x), ...real(y), ...real(page(touch.pageX, x, scrollX)), ...real(page(touch.pageY, y, scrollY)),
  ]
}
function keyWords(event) {
  return [modifiers(event), event.repeat ? 1 : 0, ...textWords(event.code || ''), ...textWords(event.key || '')]
}

export function input(canvas, push) {
  const element = canvas.ownerDocument?.defaultView || globalThis
  const scrollX = () => element.scrollX || 0
  const scrollY = () => element.scrollY || 0
  let box = ''
  function measure() {
    const rect = canvas.getBoundingClientRect()
    const left = rect.left, top = rect.top, width = rect.width, height = rect.height
    const clientWidth = canvas.clientWidth, clientHeight = canvas.clientHeight
    const key = [left, top, width, height, clientWidth, clientHeight].join(',')
    if (key === box) return
    box = key
    push(16, [1, ...real(left), ...real(top), ...real(width), ...real(height), ...real(clientWidth), ...real(clientHeight)])
  }
  measure()

  // A browser shows a gamepad only after a button press, so a frame without one costs nothing.
  const pads = new Map()
  function sendPad(pad, connected) {
    let pressed = 0
    for (let i = 0; i < Math.min(pad.buttons.length, 32); i++) if (pad.buttons[i].pressed) pressed |= 1 << i
    push(28, [
      pad.index >>> 0, connected ? 1 : 0, pad.mapping === 'standard' ? 1 : 0, pad.axes.length, pad.buttons.length, pressed >>> 0,
      ...pad.axes.flatMap(real), ...pad.buttons.flatMap(button => real(button.value)), ...textWords(pad.id),
    ])
  }
  const padState = pad => [...pad.axes, ...pad.buttons.map(button => button.value + (button.pressed ? 2 : 0))].join()
  function poll() {
    if (!pads.size) return
    for (const pad of element.navigator.getGamepads()) {
      if (!pad || !pads.has(pad.index)) continue
      const state = padState(pad)
      if (state === pads.get(pad.index)) continue
      pads.set(pad.index, state)
      sendPad(pad, true)
    }
  }
  const padIn = ({ gamepad }) => {
    pads.set(gamepad.index, padState(gamepad))
    sendPad(gamepad, true)
  }
  const padOut = ({ gamepad }) => {
    pads.delete(gamepad.index)
    sendPad(gamepad, false)
  }

  // The canvas keeps a pressed pointer as the r188 controls do, so a release outside of the page or its frame arrives.
  // Each held pointer keeps the button that pressed it.
  const held = new Map()
  const taken = new Set()
  // What a blur releases: the buttons of each pressed pointer with its last record, and the codes of the held keys.
  const pressed = new Map()
  const keys = new Map()
  let focused = true
  const down = event => {
    taken.delete(event.pointerId)
    const words = pointerWords(event)
    pressed.set(event.pointerId, { words, buttons: new Set([event.button ?? 0]) })
    push(17, words)
    try {
      canvas.setPointerCapture(event.pointerId)
      held.set(event.pointerId, event.button)
    } catch {} // The pointer is gone or locked.
  }
  const move = event => {
    const words = pointerWords(event), pointer = pressed.get(event.pointerId)
    push(18, words)
    if (pointer) {
      pointer.words = words
      // Another button of a held pointer arrives as a move that names it.
      if (event.button >= 0 && !pointer.buttons.delete(event.button)) pointer.buttons.add(event.button)
    }
    // A locked pointer has no new positions, so the movement is its own record.
    if (canvas.ownerDocument.pointerLockElement === canvas) push(25, [...real(event.movementX || 0), ...real(event.movementY || 0)])
  }
  // A pointer ends once, with the button that pressed it. The up of a pointer that was taken away stays out.
  const end = (kind, event) => {
    const words = pointerWords(event), button = held.get(event.pointerId)
    held.delete(event.pointerId)
    pressed.delete(event.pointerId)
    if (taken.delete(event.pointerId)) return
    if (kind === 20 && button !== undefined) words[2] = button >>> 0
    push(kind, words)
  }
  const up = event => end(19, event)
  const cancel = event => end(20, event)
  // After an up or a cancel the pointer is no longer held. A pointer lock takes the capture, and its up still arrives.
  const lost = event => {
    if (!held.has(event.pointerId) || canvas.ownerDocument.pointerLockElement) return
    cancel(event)
    taken.add(event.pointerId)
  }
  const wheel = event => {
    push(21, [
      modifiers(event), event.deltaMode >>> 0,
      ...real(event.deltaX || 0), ...real(event.deltaY || 0), ...real(event.deltaZ || 0),
      ...real(event.clientX || 0), ...real(event.clientY || 0),
    ])
    event.preventDefault()
  }
  const keyDown = event => {
    keys.set(event.code || event.key, [event.code, event.key])
    push(22, keyWords(event))
  }
  const keyUp = event => {
    keys.delete(event.code || event.key)
    push(23, keyWords(event))
  }
  // A page without the focus gets no releases, so the blur gives them.
  const blur = () => {
    for (const [code, key] of keys.values()) push(23, keyWords({ code, key }))
    keys.clear()
    for (const [id, { words, buttons }] of pressed) {
      for (const button of buttons) push(20, words.with(2, button >>> 0))
      held.delete(id)
      taken.add(id)
    }
    pressed.clear()
    if (focused) push(27, [0])
    focused = false
  }
  const focus = () => {
    if (!focused) push(27, [1])
    focused = true
  }
  const context = event => {
    push(24, [modifiers(event), ...real(event.clientX || 0), ...real(event.clientY || 0)])
    event.preventDefault()
  }
  canvas.addEventListener('pointerdown', down)
  canvas.addEventListener('lostpointercapture', lost)
  element.addEventListener('pointermove', move)
  element.addEventListener('pointerup', up)
  element.addEventListener('pointercancel', cancel)
  canvas.addEventListener('wheel', wheel, { passive: false })
  element.addEventListener('keydown', keyDown)
  element.addEventListener('keyup', keyUp)
  canvas.addEventListener('contextmenu', context)
  element.addEventListener('blur', blur)
  element.addEventListener('focus', focus)
  element.addEventListener('gamepadconnected', padIn)
  element.addEventListener('gamepaddisconnected', padOut)
  element.addEventListener('resize', measure)
  element.addEventListener('scroll', measure, { passive: true })
  const resizeObserver = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null
  resizeObserver?.observe(canvas)

  // Browsers without pointer events still deliver touch as pointers.
  let pointerSeen = false
  for (const [name, handler] of [['pointerdown', down], ['pointermove', move]]) {
    canvas.addEventListener(name, () => { pointerSeen = true }, { capture: true, passive: true })
    element.addEventListener(name, () => { pointerSeen = true }, { capture: true, passive: true })
  }
  const touch = (kind, button) => event => {
    if (pointerSeen) return
    for (const changed of event.changedTouches || []) push(kind, touchWords(event, changed, button, scrollX(), scrollY()))
    if (kind !== 18 || event.cancelable) event.preventDefault()
  }
  const touchStart = touch(17, 0), touchMove = touch(18, -1), touchEnd = touch(19, 0), touchCancel = touch(20, 0)
  canvas.addEventListener('touchstart', touchStart, { passive: false })
  element.addEventListener('touchmove', touchMove, { passive: false })
  element.addEventListener('touchend', touchEnd, { passive: false })
  element.addEventListener('touchcancel', touchCancel, { passive: false })

  // Canvas coordinates move with page scroll even without a resize.
  const dispose = () => {
    resizeObserver?.disconnect()
    canvas.removeEventListener('pointerdown', down)
    canvas.removeEventListener('lostpointercapture', lost)
    element.removeEventListener('pointermove', move)
    element.removeEventListener('pointerup', up)
    element.removeEventListener('pointercancel', cancel)
    canvas.removeEventListener('wheel', wheel)
    element.removeEventListener('keydown', keyDown)
    element.removeEventListener('keyup', keyUp)
    canvas.removeEventListener('contextmenu', context)
    element.removeEventListener('blur', blur)
    element.removeEventListener('focus', focus)
    element.removeEventListener('gamepadconnected', padIn)
    element.removeEventListener('gamepaddisconnected', padOut)
    element.removeEventListener('resize', measure)
    element.removeEventListener('scroll', measure)
    canvas.removeEventListener('touchstart', touchStart)
    element.removeEventListener('touchmove', touchMove)
    element.removeEventListener('touchend', touchEnd)
    element.removeEventListener('touchcancel', touchCancel)
  }
  // The gamepads have no events for a change, so the host calls this before each frame.
  dispose.poll = poll
  return dispose
}
