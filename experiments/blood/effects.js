// Evaluate the production update, a direct JS implementation and compiled Blood
// against one seeded set of T.InstancedMesh objects. No runtime hook in the app.
export function effects(pieces, bar, ribbons, original) {
  const flat = Float64Array.from(pieces.flat());
  const bytes = Uint8Array.from(atob(window.stageBase64), c => c.charCodeAt(0));
  const wasm = new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports;
  wasm.__wasm_call_ctors?.();
  const input = wasm.blood_alloc(flat.byteLength, 16);
  const output = wasm.blood_alloc(484 * 16 * 4, 16);
  if (!input || !output) throw Error("WASM allocation failed");
  new Float64Array(wasm.memory.buffer, input, flat.length).set(flat);
  const result = new Float32Array(wasm.memory.buffer, output, 484 * 16);
  const scratch = new Float32Array(result.length);

  function update(method, t, power) {
    if (method === "app") return original(t, t * (3.6 + power * 3.6), power);
    const count = Math.floor(420 * power);
    const data = method === "blood" ? result : scratch;
    if (method === "blood") {
      if (wasm.animate(t, power, input, flat.length, output, result.length) !== 64 + count) {
        throw Error("Unexpected instance count");
      }
    } else if (method === "direct") {
      direct(t, power, flat, scratch);
    } else throw Error(method);
    ribbons.count = count;
    bar.instanceMatrix.array.set(data.subarray(0, 64 * 16));
    ribbons.instanceMatrix.array.set(data.subarray(64 * 16, (64 + count) * 16));
    bar.instanceMatrix.needsUpdate = true;
    ribbons.instanceMatrix.needsUpdate = true;
  }

  function verify() {
    const snapshot = () => [...bar.instanceMatrix.array,
      ...ribbons.instanceMatrix.array.subarray(0, ribbons.count * 16)];
    let worst = 0;
    for (const t of [0, 0.125, 2.7, 60.3, 4000.125]) {
      for (const power of [0, 0.23, 0.5, 1]) {
        update("app", t, power);
        const expected = snapshot();
        for (const method of ["direct", "blood"]) {
          update(method, t, power);
          const got = snapshot();
          if (expected.length !== got.length) throw Error("Count mismatch");
          for (let i = 0; i < got.length; i++) {
            worst = Math.max(worst, Math.abs(got[i] - expected[i]));
          }
        }
      }
    }
    if (!(worst <= 0.00001)) throw Error("Transform mismatch " + worst);
    return worst;
  }
  return { update, verify };
}

// Match the Blood algorithm and memory layout to separate flattening from WASM.
function direct(t, power, pieces, out) {
  const beat = t * (3.6 + power * 3.6);
  out.fill(0, 0, 64 * 16);
  for (let i = 0; i < 64; i++) {
    const h = 0.3 + Math.abs(Math.sin(beat + i * 0.3) +
      0.45 * Math.sin(i * 1.7 + t * 7)) * (0.9 + 0.15 * power);
    const k = i * 16;
    out[k] = 0.34;
    out[k + 5] = h;
    out[k + 10] = 0.42;
    out[k + 12] = (i - 31.5) * 0.42;
    out[k + 13] = -2.92 + h / 2;
    out[k + 14] = -5;
    out[k + 15] = 1;
  }
  const count = Math.floor(420 * power);
  for (let i = 0; i < count; i++) {
    const x = pieces[4 * i];
    const fall = pieces[4 * i + 1] + t * (0.18 + 0.19 * pieces[4 * i + 3]);
    const rx = i + t * 5, ry = t * 4 + i, rz = t * 3 * x;
    const a = Math.cos(rx), b = Math.sin(rx), c = Math.cos(ry);
    const d = Math.sin(ry), e = Math.cos(rz), f = Math.sin(rz);
    const k = (64 + i) * 16;
    out[k] = c * e * 0.055;
    out[k + 1] = (a * f + b * e * d) * 0.055;
    out[k + 2] = (b * f - a * e * d) * 0.055;
    out[k + 3] = 0;
    out[k + 4] = -c * f * 0.15;
    out[k + 5] = (a * e - b * f * d) * 0.15;
    out[k + 6] = (b * e + a * f * d) * 0.15;
    out[k + 7] = 0;
    out[k + 8] = d * 0.014;
    out[k + 9] = -b * c * 0.014;
    out[k + 10] = a * c * 0.014;
    out[k + 11] = 0;
    out[k + 12] = (x - 0.5) * 18 + Math.sin(t * 2 + i) * 0.55;
    out[k + 13] = 6 - (fall - Math.floor(fall)) * 11;
    out[k + 14] = pieces[4 * i + 2] * 7 - 4;
    out[k + 15] = 1;
  }
}
