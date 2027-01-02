# Club Orbit

[Run the phone benchmark](../../docs/graphics.md) · [Live renderer files](../../pikaraoke/static/renderers/) · [Blood source](orbit.blood)

The live Alpha 1.2 scene uses [ThreeBlood 1.6.0](https://github.com/ThreeNativeHQ/threeblood/tree/3f8382e8c1b3491f0c766363daf594515c72621a) selected from [Awesome Blood](https://github.com/hashgraph-online/awesome-blood). The Blood app draws a nebula, 5,000 instanced stars, a planet, 14 rings and bloom. The matching [Three.js port](../../pikaraoke/static/renderers/three/main.js) uses Three.js r180, TSL and the BloomNode addon on WebGL2 or WebGPU. The [cherry3d port](../cherry3d/README.md) adds two more choices. The Club serves all three locally. The existing concert bundle remains independent.

## Rebuild the interactive scene

Use the pinned upstream checkout above in a separate directory. Follow its [tool setup](https://github.com/ThreeNativeHQ/threeblood/blob/3f8382e8c1b3491f0c766363daf594515c72621a/README.md#quick-start) for Blood 0.0.23 and the matching LLVM tools. From that checkout, set the path to this Club repository and run

```sh
club="/absolute/path/to/pikaraoke"
tools/web/build "$club/graphics/threeblood"
cp dist/app.wasm "$club/pikaraoke/static/renderers/blood/app.wasm"
```

The checked-in Linux build used Blood 0.0.23 and local LLVM 19. The upstream wrapper checks for a different LLVM version. These are the equivalent single-threaded build steps used for the preview, with the same source and compiler available in the upstream checkout.

```sh
work=$(mktemp -d)
tools/workspace "$work" "$club/graphics/threeblood" wasm
tools/acl/link "$work" "$work/tools/entry" wasm
tools/lower/build "$work" game web.root --release --emit cdylib --target wasm32-unknown-unknown -o app.wasm
cp "$work/app.wasm" "$club/pikaraoke/static/renderers/blood/app.wasm"
```

The bundled Wasm SHA-256 is `2e9bccc0828dabb2bb50f464925235fb6c7d26b01bb6accec2802fbc8585efd0`. The host files and notices come from the same upstream revision. Preserve the Club’s HTML, single-threaded entry point, benchmark hooks and MIME fallback in `app.js` when refreshing upstream files. The shared [probe](../../pikaraoke/static/renderers/probe.js) waits for completed frames. The [TV manager](../../pikaraoke/static/graphics-tv.js) owns fallback, visibility and cancellation. Three.js modules, BloomNode and their license come from the pinned npm dependency. Run `npm run build:stage` for changes to the classic [stage](../stage.js).

Verify a new build through the real local TV page with a signed-in phone. Try all four mode buttons, stop a test, queue a singer during a second test, then finish one comparison. Repeat with WebGPU disabled and check WebGL context loss and recovery. The original stage still handles the other worlds, videos and Lucky Points.

## Silent video

The [Alpha 1.1 clip](../../pikaraoke/blood/club-orbit.mp4) remains available under **Home → Intermission videos**. It is 192 frames of silent H.264, 1280 × 720 at 24 fps, rendered separately with an [earlier ThreeBlood revision](https://github.com/ThreeNativeHQ/threeblood/tree/0a771daa2bfb43fa236c0237c691441f305f3ce7). The capture used a software WebGPU offscreen texture and FFmpeg. Saving an enabled video rotation plays the clip independently of live rendering.
