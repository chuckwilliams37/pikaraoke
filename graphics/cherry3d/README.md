# The Club stage on cherry3d

[Phone controls and test method](../../docs/graphics.md) · [Scene source](../../pikaraoke/static/renderers/cherry/main.js) · [ThreeBlood and Three.js](../threeblood/README.md)

This preview pins [cherry3d at dfcc6dd](https://github.com/juanpimg/cherry3d/tree/dfcc6ddb5fb7f998acfea536ed66f9d4b2046930). Both **cherry3d GL** and **cherry3d GPU** run its Blood WebAssembly runtime. The TV loads the assets from the Club server when selected. No compiler, account or CDN is needed at the party.

The port uses the SDK's camera, post-processing, planet mesh, instanced points and shared indexed ring geometry. The sky and planet have matching custom [GLSL](../../pikaraoke/static/renderers/cherry/material.js) and [WGSL](material.wgsl) materials. The sphere uses 32 by 22 subdivisions because the larger 64 by 48 mesh trapped in the pinned runtime. The 5,000 stars use the primitive buffer described in the upstream web runtime. Check those offsets and the shader hooks whenever updating the SDK.

The benchmark uses fresh frames at the requested resolution. It checks the backend and device on each frame, including after SDK initialization. If a WebGPU request selects GL internally, the test skips that GPU result. Live previews can use GL automatically. The [worlds](../../pikaraoke/static/renderers/cherry/worlds.js) share [indexed shapes and animation rigs](../../pikaraoke/static/renderers/cherry/models.js). They are native cherry3d interpretations. The models, atmosphere and water reflections differ from the original Three.js versions. The [scenery shader](worlds.glsl) uses a small common subset of GLSL and WGSL. The importer emits both forms. Christmas decorations are dynamic, with snow, hats, lights and balloon trim. The original visitor cast and film theater continue to use the classic stage.

For a benchmark, the [original stage source](../stage.js) provides manual frame control to the [Three.js pass](../../pikaraoke/static/renderers/stage/main.js). Both stage implementations use the same silent Lucky Points sample, the real fireworks code and a fixed 96-point tier. Live scoring uses the normal draw and overlay. The remote cannot choose an actual score.

When a scene changes visibility or draw groups between frames, the pinned WebGPU bridge can rebuild a bundle before the pass declares its target. The importer initializes its attachment format from the runtime HDR flag. A separate warmup check rejects black canvases before a result is recorded.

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

After importing, inspect the diff, run `npm test` at the Club root, then use **Remote → TV graphics → TV benchmark**. Check the three rows for the eight worlds and Lucky Points, the five rows for Club Orbit, and both GL results on a WebGL2-only browser. The original stage bundle is rebuilt with `npm run build:stage`.

## Validation notes

On a Linux Chromium test system, a native WebGPU configuration reported completed work while rendering black canvases, including on Orbit. Earlier WebGPU timings from that setup were removed. A software WebGPU adapter produced visible scenes and is flagged in the results. Use the [phone test](../../docs/graphics.md) on the target hardware to choose a renderer.
