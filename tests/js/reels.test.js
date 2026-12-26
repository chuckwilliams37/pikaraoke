import { it, expect, vi, afterEach } from "vitest";
import "../../pikaraoke/static/reels.js";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
});

it("spends only visible time, rotates clips, loops ranges, and resumes separate positions", async () => {
  vi.useFakeTimers();
  document.body.innerHTML = '<div id="party" class="lobby"></div><div id="score" style="display:none"></div><div id="screensaver"></div><div id="permissions-modal"></div>';
  const root = document.getElementById("party");
  vi.stubGlobal("pikaraokeConfig", {basePath:""});
  vi.stubGlobal("fetch", async () => ({ok:true,json:async()=>({gap:0,clips:[
    {file:"family",start:900,end:0,turn:5,full:true},
    {file:"family",start:30,end:32,turn:0,full:false}
  ]})}));
  const media = HTMLMediaElement.prototype;
  vi.spyOn(media,"paused","get").mockImplementation(function(){ return !this.playing; });
  vi.spyOn(media,"readyState","get").mockReturnValue(4);
  vi.spyOn(media,"duration","get").mockReturnValue(1320);
  vi.spyOn(media,"play").mockImplementation(async function(){ this.playing=true; this.onplaying(); });
  vi.spyOn(media,"pause").mockImplementation(function(){ this.playing=false; });
  vi.spyOn(media,"load").mockImplementation(()=>{});
  const step = () => vi.advanceTimersByTimeAsync(100);
  const load = async () => {
    await step();
    const video = root.querySelector("video");
    video.onloadedmetadata();
    await step();
    return video;
  };
  const remote = window.startReels(root,()=>{});
  const first = await load();
  expect(first.muted).toBe(true);
  expect(first.currentTime).toBe(900);
  expect(root.classList.contains("cinema")).toBe(true);
  first.currentTime=902;
  root.hidden=true;
  await vi.advanceTimersByTimeAsync(9000);
  expect(first.paused).toBe(true);
  root.hidden=false;
  await step();
  expect(first.paused).toBe(false);
  remote("reel_full");
  expect(root.classList.contains("cinema")).toBe(false);
  first.currentTime=905;
  await step();
  const second = await load();
  expect(second.currentTime).toBe(30);
  second.currentTime=32;
  await step();
  expect((await load()).currentTime).toBe(905);
  remote("reel_next");
  expect((await load()).currentTime).toBe(30);
});
