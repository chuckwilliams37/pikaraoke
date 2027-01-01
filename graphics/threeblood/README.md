# Club Orbit

[ThreeBlood](https://github.com/ThreeNativeHQ/threeblood/tree/0a771daa2bfb43fa236c0237c691441f305f3ce7) was selected from [Awesome Blood](https://github.com/hashgraph-online/awesome-blood). The project targets browser WebGPU and offers scene, shader and animation APIs that map well to the existing concert. The original scene in [orbit.blood](orbit.blood) creates the nebula, 5,000 stars, ringed planet, bloom and camera in Blood. No external models, textures or music are required.

The [included clip](../../pikaraoke/blood/club-orbit.mp4) is 192 frames of silent H.264, 1280 × 720 at 24 fps. Preview it under **Home → Intermission videos**. It stays off TV until the host approves and saves an enabled rotation. Playback uses the existing video element.

## Rebuild the interactive scene

Use a separate ThreeBlood checkout at the revision above. Follow the [project build instructions](https://github.com/ThreeNativeHQ/threeblood/blob/0a771daa2bfb43fa236c0237c691441f305f3ce7/README.md#quick-start) for its own Blood 0.0.23 compiler and toolchain. From that checkout, after setup, run the following with the path to this source directory.

```sh
tools/web/build "/path/to/pikaraoke/graphics/threeblood"
python3 -m http.server 8000 --bind 127.0.0.1 --directory dist
```

The Linux trial used ThreeBlood's workspace, linking and lowering scripts with a separate 0.0.23 compiler and locally available LLVM 19 tools. The direct headless WebGPU canvas failed to present reliable frames on the test machine. For the included video, the test host rendered to an offscreen RGBA texture with software WebGPU, copied the frames to a capture canvas at fixed 1/24-second time steps, and encoded the frames with FFmpeg. The capture host was a local test adaptation. The commands above build the interactive version only.

Keep the working live WebGL stage, reduced-motion behavior and phone controls. A future live replacement needs successful device-loss recovery, measured frame pacing on the target Mac, video compositing, full-screen behavior, and parity across every world and seasonal variation. No runtime compiler, remote assets or WebGPU support are needed for the shipped scene.
