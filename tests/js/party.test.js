import { it, expect, vi, afterEach } from "vitest";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("refreshes titles, respects playback and overlay, and clears local photos", async () => {
  vi.useFakeTimers();
  history.replaceState(null, "", "/splash?party=1");
  document.body.innerHTML = '<div id="party" hidden></div>';
  const root = document.querySelector("#party");
  vi.stubGlobal("PikaraokeConfig", {ideasUrl: "/ideas"});
  const fetchIdeas = vi.fn(async () => ({ok: true, json: async () => ["New song"]}));
  vi.stubGlobal("fetch", fetchIdeas);
  const click = vi.spyOn(HTMLInputElement.prototype, "click").mockImplementation(() => {});
  URL.createObjectURL = () => "blob:test";
  URL.revokeObjectURL = vi.fn();
  await import("../../pikaraoke/static/party.js");
  const stage = window.partyStage;
  stage.update({}, false);
  await vi.advanceTimersByTimeAsync(10000);
  expect(root.textContent).toContain("New song");
  await vi.advanceTimersByTimeAsync(50000);
  expect(fetchIdeas).toHaveBeenCalledTimes(2);
  stage.update({up_next: "Song", next_user: "<b>Alex</b>"}, false);
  expect(root.textContent).toContain("<b>Alex</b>");
  expect(root.querySelector("b")).toBeNull();
  document.dispatchEvent(new KeyboardEvent("keydown", {key: "p"}));
  const picker = click.mock.instances[0];
  Object.defineProperty(picker, "files", {value: [{type: "image/jpeg"}]});
  picker.onchange();
  expect(root.querySelector("img").hidden).toBe(false);
  document.dispatchEvent(new KeyboardEvent("keydown", {key: "P", shiftKey: true}));
  expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:test");
  expect(root.querySelector("img").hidden).toBe(true);
  stage.update({}, true);
  expect(root.hidden).toBe(true);
  stage.update({now_playing: "Song"}, false);
  expect(root.hidden).toBe(true);
  await vi.advanceTimersByTimeAsync(90000);
  expect(fetchIdeas).toHaveBeenCalledTimes(2);
});

it("waits for an empty queue, resumes interrupted awards, then returns to the lobby", async () => {
  vi.resetModules();
  vi.useFakeTimers();
  history.replaceState(null, "", "/splash?party=1");
  document.body.innerHTML = '<div id="party" hidden></div>';
  const root = document.querySelector("#party");
  vi.stubGlobal("PikaraokeConfig", {ideasUrl: "/ideas"});
  vi.stubGlobal("fetch", async () => ({ok: true, json: async () => []}));
  await import("../../pikaraoke/static/party.js");
  const stage = window.partyStage;
  stage.update({up_next:"Song",next_user:"Alex"}, false);
  const cards = ["Sam", "Jo"].map(name => ({name, title:"Prize", line:"Take a bow!"}));
  stage.preview({show:{id:"local",cards}, voting:false, banter:["Dinner is backstage."]});
  expect(root.textContent).toContain("Alex");
  stage.update({}, false);
  expect(root.textContent).toContain("Sam");
  stage.update({now_playing:"Song"}, false);
  await vi.advanceTimersByTimeAsync(30000);
  expect(root.hidden).toBe(true);
  stage.update({}, false);
  expect(root.textContent).toContain("Sam");
  await vi.advanceTimersByTimeAsync(10000);
  expect(root.textContent).toContain("Jo");
  await vi.advanceTimersByTimeAsync(10000);
  expect(root.classList.contains("ceremony")).toBe(false);
  stage.update({up_next:"Duet",next_user:"Alex"}, false);
  expect(root.textContent).toContain("Alex");
});

it("refreshes consent before replaying an interrupted award or its picture",async()=>{
  vi.resetModules();
  vi.useFakeTimers();
  history.replaceState(null, "", "/splash?party=1");
  document.body.innerHTML = '<div id="party" hidden></div>';
  const root = document.querySelector("#party");
  vi.stubGlobal("PikaraokeConfig",{ideasUrl:"/ideas"});
  vi.stubGlobal("pikaraokeConfig",{basePath:""});
  vi.stubGlobal("socket",{on:vi.fn()});
  const award = vi.fn();
  vi.stubGlobal("initClubEmcee",()=>({award,configure:vi.fn(),stop:vi.fn()}));
  let photo="approved";
  vi.stubGlobal("fetch",async url=>({ok:true,json:async()=>url.endsWith("/stage")?
    {show:{id:"night",cards:[{title:"Bravo",name:"Jo",line:"Well done",photo}]},banter:[],voting:false}:
    url.endsWith("/selfies")?{enabled:true,approved:photo?[photo]:[]}:[]}));
  await import("../../pikaraoke/static/party.js");
  const stage=window.partyStage;
  stage.update({},false);
  await vi.advanceTimersByTimeAsync(1);
  expect(award).toHaveBeenCalledOnce();
  expect(root.querySelector("img").src).toContain("/approved");
  stage.update({now_playing:"Track"},false);
  photo=null;
  stage.update({},false);
  expect(root.querySelector("img").hasAttribute("src")).toBe(false);
  expect(award).toHaveBeenCalledOnce();
  await vi.advanceTimersByTimeAsync(1);
  expect(award).toHaveBeenCalledTimes(2);
  expect(award.mock.lastCall[0].photo).toBe(null);
  expect(root.querySelector("img").hidden).toBe(true);
});
