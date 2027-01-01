// In-memory instrumentation. Never write the TV bundle or use the singer's browser.
import { build } from "esbuild";
import { createRequire } from "node:module";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { execFileSync } from "node:child_process";

const puppeteer = createRequire(import.meta.url)("puppeteer-core");
const dir = dirname(fileURLToPath(import.meta.url));
const graphics = resolve(dir, "../../graphics");
const wasm = await readFile(process.argv[2]);
const saveTo = process.argv[3] && resolve(process.argv[3]);
const production = await readFile(join(graphics, "stage.js"), "utf8");
const start = production.indexOf("    pose.rotation.set(0,0,0);\n    for (let i=0;i<64;i++)");
const end = production.indexOf("    decorate(t,mode);", start);
if (start < 0 || end < start) throw Error("Recheck stage.js instrumentation");
const setup = `
  const ops = effects(pieces, bar, ribbons, (t,beat,power)=>{
    ${production.slice(start, end)}
  });
  const pixel = new Uint8Array(4);
  let method = "app";
  window.lab = {
    ...ops,
    canvas, gl,
    render(kind, i) {
      method = kind;
      const ms = 1000 + i * (1000 / 30);
      last = ms - 1000 / 30;
      draw(ms);
      // Force GPU completion before stopping the timer.
      gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
    }
  };
  function draw(ms) {`;
const source = 'import {effects} from "../experiments/blood/effects.js";\n' +
  (production.slice(0, start) + "    ops.update(method,t,power);\n" + production.slice(end))
    .replace("function draw(ms) {", setup)
    .replaceAll("frame=requestAnimationFrame(draw);", "")
    .replace("} catch {", "} catch (e) { throw e;");
const { outputFiles } = await build({
  stdin: { contents: source, resolveDir: graphics },
  bundle: true, minify: true, write: false, target: "es2020"
});

const args = ["--no-first-run", "--mute-audio", "--window-size=1920,1080"];
if (process.platform === "linux") args.push("--use-gl=angle", "--use-angle=gl");
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME, headless: true, args,
  defaultViewport: {width:1920, height:1080, deviceScaleFactor:1}
});
const tmp = await mkdtemp(join(tmpdir(), "club-screen-"));
try {
  const file = join(tmp, "screen.html");
  await writeFile(file, `<!doctype html><style>
    *{margin:0}main,video,canvas{display:block;width:100vw;height:100vh;overflow:hidden}
    [hidden]{display:none}</style><main><button>Full screen</button><video muted hidden></video></main>
    <script>document.querySelector("button").onclick=async function(){
    await document.querySelector("main").requestFullscreen();this.remove()}</script>`);
  const page = await browser.newPage();
  page.on("pageerror", err => console.error(err));
  page.on("console", msg => { if (msg.type() === "error") console.error(msg.text()); });
  await page.goto(pathToFileURL(file).href);
  await page.click("button");
  await page.waitForFunction(() => document.fullscreenElement && !document.querySelector("button"));
  await page.evaluate(base64 => {
    window.stageBase64 = base64;
    let seed = 7654321;
    Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  }, wasm.toString("base64"));
  await page.addScriptTag({content:outputFiles[0].text});
  const summary = await page.evaluate(() => {
    if (!window.concert(document.fullscreenElement, 2, 1)) throw Error("No production renderer");
    const { canvas, verify, gl, update, render } = window.lab;
    const renderer = gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL);
    const maxError = verify();
    for (let i = 0; i < 30; i++) render("app", i);
    if (canvas.width !== 1920 || canvas.height !== 1080) throw Error("Unexpected canvas size");
    function collect(n, fn) {
      const keys = ["app", "direct", "blood"];
      const timings = {app:[], direct:[], blood:[]};
      for (let i = -6; i < n; i++) {
        for (let j = 0; j < keys.length; j++) {
          const key = keys[(i + j + 6) % 3];
          const start = performance.now();
          const scale = fn(key, i + 6);
          if (i >= 0) timings[key].push((performance.now() - start) / scale);
        }
      }
      return Object.fromEntries(Object.entries(timings).map(([k, times])=>{
        times.sort((a,b)=>a-b);
        const pct = p => +times[Math.ceil(n*p)-1].toFixed(5);
        return [k, {median:pct(0.5),p95:pct(0.95)}];
      }));
    }
    const matrix_ms = collect(36, (key, i) => {
      for (let j = 0; j < 150; j++) update(key, i + j/30, 1);
      return 150;
    });
    const frame_ms = collect(120, (key, i) => { render(key, i); return 1; });
    if (gl.isContextLost() || gl.getError()) throw Error("WebGL error");
    return {renderer, size:[canvas.width,canvas.height], maxError, matrix_ms, frame_ms};
  });
  console.error("Live render verified", summary.renderer);
  const movie = join(tmp, "stage.mp4");
  const jpeg = join(tmp, "frames.mjpg");
  const frames = 150;
  for (const key of ["app", "direct", "blood"]) {
    const start = performance.now();
    for (let i=0; i<frames; i+=5) {
      const data = await page.evaluate((key, i) => Array.from({length:5}, (_,j)=>{
        window.lab.render(key, i+j);
        return window.lab.canvas.toDataURL("image/jpeg", 0.94).split(",")[1];
      }), key, i);
      await writeFile(jpeg, Buffer.concat(data.map(s=>Buffer.from(s,"base64"))), {flag:i?"a":"w"});
    }
    const capture = performance.now() - start;
    execFileSync("ffmpeg", ["-v","error","-y","-f","mjpeg","-framerate","30","-i",jpeg,
      "-an","-c:v","libx264","-preset","veryfast","-crf","17","-pix_fmt","yuv420p",
      "-movflags","+faststart",movie]);
    summary[key+"_prerender_ms"] = {jpeg:Math.round(capture), total:Math.round(performance.now()-start)};
    console.error("Encoded", key);
  }
  summary.replay = await page.evaluate(async () => {
    const video = document.querySelector("video");
    window.concert(null);
    video.hidden = false;
    video.src = "stage.mp4";
    const done = new Promise((resolve,reject)=>{
      video.onended = resolve;
      video.onerror = () => reject(Error("Video playback failed"));
      setTimeout(()=>reject(Error("Playback timed out")),15000);
    });
    await video.play();
    await done;
    const {totalVideoFrames, droppedVideoFrames} = video.getVideoPlaybackQuality();
    if (!document.fullscreenElement?.contains(video) || video.videoWidth !== 1920 ||
        video.videoHeight !== 1080 || video.clientWidth !== innerWidth ||
        video.clientHeight !== innerHeight || totalVideoFrames < 149) throw Error("Incomplete replay");
    return {totalVideoFrames,droppedVideoFrames,fullscreen:true,seconds:video.duration};
  });
  if (saveTo) await writeFile(saveTo, await readFile(movie), {flag:"wx"});
  console.log(JSON.stringify(summary, null, 2));
} finally {
  await browser.close();
  await rm(tmp, { recursive:true, force:true });
}
