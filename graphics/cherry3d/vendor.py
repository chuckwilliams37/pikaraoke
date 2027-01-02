"""Vendor the small self-contained Orbit subset from an unpacked cherry3d web build."""

import re
import sys
from pathlib import Path
from shutil import copyfile

src = Path(sys.argv[1])
dst = Path(__file__).resolve().parents[2] / "pikaraoke/static/renderers/cherry/sdk"
(dst / "wgsl").mkdir(exist_ok=True, parents=True)
for filename in (
    "LICENSE",
    "NOTICE",
    "THIRD-PARTY-NOTICES.md",
    "index.js",
    "api.js",
    "webgpu.js",
    "effects.js",
    "wgsl/mesh.wgsl",
    "wgsl/pbr.wgsl",
    "wgsl/prims.wgsl",
    "wgsl/post.wgsl",
    "wgsl/cull.wgsl",
    "wgsl/hiz.wgsl",
    "wgsl/particles.wgsl",
    "wgsl/ssr.wgsl",
    "wgsl/gi.wgsl",
):
    copyfile(src / filename, dst / filename)

copyfile(src / "dist/cherry3d-web.wasm", dst / "cherry3d-web.wasm")


def replace(name, before, after):
    path = dst / name
    text = path.read_text()
    if text.count(before) != 1:
        raise ValueError(
            f"Unexpected cherry3d source in {name}. Review the integration."
        )
    path.write_text(text.replace(before, after))


# The parent chooses exact physical dimensions for all backends, even on Retina.
replace("index.js", "window.devicePixelRatio||1", "1")
replace("webgpu.js", "window.devicePixelRatio || 1", "1")
# The SDK may rebuild a render bundle before it emits WG_PASS on a later
# frame. Seed its attachment format from this frame's HDR flag (I_POST_FLAGS).
replace(
    "webgpu.js",
    "postActive = false, postSamples = 1,",
    "postActive = !!(u32[(state.si >>> 2) + 8230] & 1), postSamples = 1,",
)
# Keep shader customization local to this SDK instance. No browser API overrides.
replace("index.js", "E.shaderSource(r,t)", "E.shaderSource(r,orbitShader(t))")
index = dst / "index.js"
index.write_text("import {orbitShader} from '../material.js';\n" + index.read_text())
# The scenery function only uses operations shared by GLSL and WGSL.
# Keep a single source for the sky, water, stage lighting and balloon silk.
worlds = Path(__file__).with_name("worlds.glsl").read_text()
(dst.parent / "scenery.js").write_text(
    "// Generated from graphics/cherry3d/worlds.glsl by vendor.py\n"
    + "export const scenery = "
    + chr(96)
    + worlds
    + chr(96)
    + ";\n"
)
wgsl = re.sub(
    r"vec3 scenery\(.*\) \{",
    "fn scenery(uv: vec2f, t: f32, id: f32, normal: vec3f) -> vec3f {",
    worlds,
)
wgsl = re.sub(r"\b(?:float|vec[23]) (\w+) =", r"var \1 =", wgsl)
wgsl = re.sub(r"\b(vec[23])\(", r"\1f(", wgsl)
replace(
    "wgsl/mesh.wgsl",
    "fn lit_rgb(v: V) -> vec3f {",
    Path(__file__).with_name("material.wgsl").read_text()
    + wgsl
    + """
fn lit_rgb(v: V) -> vec3f {
    if v.color.r >= 20.0 {
        return scenery(v.pos.xy / v.color.g, v.color.b, v.color.r-20.0, v.normal);
    }
    if v.color.r > 9.0 {
        return orbit(v.color.rgb, v.normal, v.pos.xy);
    }""",
)
# Avoid trailing whitespace changes in subsequent package refreshes.
for path in dst.rglob("*"):
    if path.is_file() and path.suffix != ".wasm":
        path.write_text(
            "\n".join(line.rstrip() for line in path.read_text().splitlines()).rstrip()
            + "\n"
        )
