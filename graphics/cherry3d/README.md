# Club Orbit on cherry3d

[Phone controls and test method](../../docs/graphics.md) · [Scene source](../../pikaraoke/static/renderers/cherry/main.js) · [ThreeBlood and Three.js](../threeblood/README.md)

This preview pins [cherry3d at dfcc6dd](https://github.com/juanpimg/cherry3d/tree/dfcc6ddb5fb7f998acfea536ed66f9d4b2046930). Both **cherry3d GL** and **cherry3d GPU** run its Blood WebAssembly runtime. The TV loads the assets from the Club server when selected. No compiler, account or CDN is needed at the party.

The port uses the SDK's camera, post-processing, planet mesh, instanced points and shared indexed ring geometry. The sky and planet have matching custom [GLSL](../../pikaraoke/static/renderers/cherry/material.js) and [WGSL](material.wgsl) materials. The sphere uses 32 by 22 subdivisions because the larger 64 by 48 mesh trapped in the pinned runtime. The 5,000 stars use the primitive buffer described in the upstream web runtime. Check those offsets and the shader hooks whenever updating the SDK.

The benchmark uses fresh frames at the requested resolution. It checks the backend and device on each frame, including after SDK initialization. If a WebGPU request selects GL internally, the test skips that GPU result. Live previews can use GL automatically. The TV stays on its original stage for the other worlds and Lucky Points.

## Rebuild the bundled files

Use Blood 0.0.30, LLVM 19 with wasm-ld on PATH, and Python 3. Set CLUB to the absolute path of this Club checkout. In a separate directory run

```sh
git clone https://github.com/juanpimg/cherry3d.git
cd cherry3d
git checkout --detach dfcc6ddb5fb7f998acfea536ed66f9d4b2046930
CHERRY3D_SKIP_CODECS=1 sh js/web/build.sh
python3 "$CLUB/graphics/cherry3d/vendor.py" js/web
```

The import script accepts the built web source directory or an unpacked web package containing all nine WGSL files. The original 0.1.0 archive omitted two startup shaders. [Upstream PR #6](https://github.com/juanpimg/cherry3d/pull/6) addresses packaging. The Club includes both files and can run independently of the PR.

The script preserves the [MIT license](../../pikaraoke/static/renderers/cherry/sdk/LICENSE) and notices. It fixes the pixel ratio at one to honor the benchmark resolution, adds the Orbit material hooks and normalizes whitespace. The WebAssembly binary is unmodified. Its SHA-256 in this build is `c4361242387d6df64aa0b1f42d6f23125c9c73d473219922cdda4d633873ce40`. Orbit does not load external models or the optional codecs.

After importing, inspect the diff, run `npm test` at the Club root, then use **Remote → Club Orbit → TV benchmark** on a local TV. Check all five results with hardware WebGPU and only the two GL results on a WebGL2-only browser.

## First hardware comparison

One run per resolution in headless Chromium on Linux, with an NVIDIA RTX 4060 for WebGL2 and a native NVIDIA WebGPU adapter. Each value is the median of three passes. The benchmark waited for GPU completion and ran near the browser's 60 Hz ceiling. Live previews aim for 30 FPS.

| Club Orbit mode | 720p FPS | 720p start | 1080p FPS | 1080p p95 | 1080p start |
| --- | ---: | ---: | ---: | ---: | ---: |
| Three.js GL | 59.9 | 139 ms | 60.0 | 18.9 ms | 173 ms |
| Three.js GPU | 60.0 | 266 ms | 60.1 | 19.0 ms | 309 ms |
| ThreeBlood | 60.2 | 247 ms | 60.0 | 19.9 ms | 246 ms |
| cherry3d GL | 60.1 | 78 ms | 60.2 | 22.1 ms | 113 ms |
| cherry3d GPU | 60.1 | 241 ms | 60.1 | 19.4 ms | 256 ms |

All five modes reached similar frame rates here. cherry3d GL had the shortest startup time at both resolutions and the highest 1080p p95 frame time. The geometry, shaders and browser caches differ. Use the phone test on the target computer before choosing a favorite.
