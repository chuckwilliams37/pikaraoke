"""Vendor the small self-contained Orbit subset from an unpacked cherry3d web build."""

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
# Keep shader customization local to this SDK instance. No browser API overrides.
replace("index.js", "E.shaderSource(r,t)", "E.shaderSource(r,orbitShader(t))")
index = dst / "index.js"
index.write_text("import {orbitShader} from '../material.js';\n" + index.read_text())
replace(
    "wgsl/mesh.wgsl",
    "fn lit_rgb(v: V) -> vec3f {",
    Path(__file__).with_name("material.wgsl").read_text()
    + """
fn lit_rgb(v: V) -> vec3f {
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
