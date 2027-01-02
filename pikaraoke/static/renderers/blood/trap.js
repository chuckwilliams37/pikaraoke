// A Blood trap reaches JavaScript as "unreachable". The trap byte of the module holds the cause.
const CAUSES = {
  1: 'number overflow',
  4: 'index out of bounds',
  9: 'assert failed',
  18: 'the app used a disposed object, or a property that is null or that the object does not have',
  19: 'the app freed a value two times'
}
export function named(exports) {
  const call = run => (...values) => {
    try { return run(...values) } catch (error) {
      const cause = CAUSES[new Uint8Array(exports.memory.buffer)[exports.__blood_last_trap_ptr()]]
      throw error instanceof WebAssembly.RuntimeError && cause ? Error('ThreeBlood: ' + cause, { cause: error }) : error
    }
  }
  return Object.fromEntries(Object.entries(exports).map(([name, value]) => [name, typeof value === 'function' ? call(value) : value]))
}
