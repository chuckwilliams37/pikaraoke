import {afterEach, expect, it, vi} from "vitest";
import {readFileSync} from "node:fs";

// Use the shipped structure, expanding just the button macro in this DOM test.
const source = readFileSync("pikaraoke/templates/partials/remote.html","utf8");
const markup = source.slice(source.indexOf("<dialog"), source.indexOf("</dialog>")+9)
  .replace(/{{ key\('([^']+)','([^']+)','([^']+)'\) }}/g,
    '<button data-command="$1"><i></i><span>$3</span></button>');
const get = query => document.querySelector(query);
const key = command => get('[data-command="'+command+'"]');
const active = {remote:true,shared:true,host:false,seasons:{off:"Off"},wipe_ms:750};
const playing = {now_playing:"First Light",now_playing_user:"Jo",playback_id:"a",volume:0.75};
let lifetime;

async function setup() {
  vi.resetModules();
  vi.stubGlobal("$",fn=>fn());
  vi.stubGlobal("pikaraokeConfig",{basePath:"/club"});
  vi.stubGlobal("clubFamily",{reloadTurn:vi.fn()});
  vi.stubGlobal("fetch",vi.fn(async()=>({ok:true,json:async()=>active})));
  document.body.innerHTML = '<button id="remote-launch"><i></i></button>'+
    '<div id="focus-slot"><div id="home-remote"></div></div>'+markup;
  const sheet=get("#remote-sheet");
  sheet.showModal=()=>{sheet.open=true;};
  sheet.close=()=>{sheet.open=false;sheet.dispatchEvent(new Event("close"));};
  await import("../../pikaraoke/static/remote.js");
  lifetime = new AbortController();
  const remote=window.clubRemote;
  remote.mount(vi.fn(), lifetime.signal);
  remote.turn(playing);
  remote.status(active);
  return remote;
}
afterEach(()=>{
  lifetime?.abort();
  delete window.clubRemote;
  delete window.clubPartyCall;
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

it("presents the right actions on Home and sends just one turn-specific command",async()=>{
  const remote=await setup();
  expect(get("#home-remote #tv-remote").hidden).toBe(false);
  expect(key("play").textContent).toBe("Pause");
  expect(get("meter").value).toBe(75);
  expect(key("clear_local").hidden).toBe(true);
  expect(get("#remote-video").hidden).toBe(true);
  key("play").click();
  key("play").click();
  expect(fetch).toHaveBeenCalledTimes(1);
  const [url,options]=fetch.mock.calls[0];
  expect(url).toBe("/club/api/party/phone");
  expect(JSON.parse(options.body)).toEqual({action:"remote",command:"play",turn:{id:"a",paused:false}});
  await vi.waitFor(()=>expect(key("play").disabled).toBe(false));
  remote.turn({...playing,is_paused:true});
  expect(key("play").textContent).toBe("Resume");
  remote.turn({volume:1,up_next:"River",party_break:true});
  expect(key("skip").disabled).toBe(true);
  expect(key("play").disabled).toBe(true);
  expect(key("louder").disabled).toBe(true);
  expect(get("#tv-remote").dataset.transport).toBe("false");
  remote.turn({volume:0,up_next:"River",up_next_file:"river.mp4",next_user:"Jo"});
  expect(key("play").textContent).toBe("Start");
  expect(key("restart").disabled).toBe(true);
  expect(key("quieter").disabled).toBe(true);
});

it("moves the same controls across pages and immediately honors lock, offline and host access",async()=>{
  const remote=await setup();
  const panel=get("#tv-remote");
  get("[data-expand]").click();
  expect(get("#remote-sheet[open] #tv-remote")).toBe(panel);
  remote.status({remote:false});
  expect(panel.hidden).toBe(true);
  key("play").click();
  expect(fetch).not.toHaveBeenCalled();
  remote.status(null);
  expect(get("#remote-access button").hidden).toBe(false);
  remote.status({...active,host:true,videos:true});
  expect(key("clear_local").hidden).toBe(false);
  expect(get("#remote-video").hidden).toBe(false);
  get("[data-close]").click();
  expect(get("#home-remote #tv-remote")).toBe(panel);
  lifetime.abort();
  get("#focus-slot").remove();
  get("#remote-launch").click();
  await vi.waitFor(()=>expect(panel.hidden).toBe(false));
  expect(get("#remote-sheet[open] #tv-remote")).toBe(panel);
  expect(key("clear_local").hidden).toBe(true);
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({action:"status"});
});

it("starts one batch from the host remote and opens a saved pick without retesting",async()=>{
  await import("../../pikaraoke/static/graphics-scenes.js");
  await import("../../pikaraoke/static/graphics-phone.js");
  document.body.innerHTML=markup;
  const phone=window.createGraphicsPhone(get("#remote-sheet"),get("#graphics-panel"));
  const graphics={mode:"auto",screens:1,idle:true,available:true,height:1080};
  phone.status({...active,host:true,graphics});
  const call=vi.fn().mockResolvedValue({
    ...graphics,testing:true,available:false,
    test:{all:true,scene:5,status:"running",height:1080,steps:45,total:96}
  });
  vi.stubGlobal("clubPartyCall",call);
  get("[data-test=all]").click();
  get("[data-test=all]").click();
  await vi.waitFor(()=>expect(get("[data-test=stop]").hidden).toBe(false));
  expect(call).toHaveBeenCalledWith("host","graphics_all",{height:1080,scene:8});
  expect(get("[data-batch-status]").textContent).toContain("6 of 10 · Aurora Lake");
  expect(get("#graphics-panel progress").value).toBe(45);
  phone.status({...active,host:true,graphics:{
    ...graphics,autoRenderers:{9:"cherry_gl"},sources:{9:"9:720"},
    history:{"9:720":{results:{cherry_gl:{fps:59,p95:21,first:51}}}},unsaved:true
  }});
  get("[data-test-status]").scrollIntoView=vi.fn();
  get("[data-view]").click();
  expect(get("[data-scene]").value).toBe("9");
  expect(get("[data-resolution]").value).toBe("720");
  expect(get(".auto-pick").textContent).toContain("cherry3d GL");
  expect(get("[data-unsaved]").hidden).toBe(false);
  expect(call).toHaveBeenCalledOnce();
  phone.status({...active,graphics:{mode:"auto",screens:1}});
  expect(get("[data-benchmark]").hidden).toBe(true);
  expect(get("[data-view]")).toBeNull();
  expect(get(".auto-pick")).toBeNull();
});
