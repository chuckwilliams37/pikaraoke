import {it,expect,vi,afterEach} from "vitest";
import {readFileSync} from "node:fs";
import "../../pikaraoke/static/geek.js";
import "../../pikaraoke/static/geek-phone.js";

const markup=readFileSync("pikaraoke/templates/home.html","utf8").match(/<details [^>]*id="geek-mode"[\s\S]*?<\/details>/)[0];

function setup(){
  vi.useFakeTimers();
  const hooks={};
  const bus={connected:true,timeout:()=>bus,emit:vi.fn((e,data,cb)=>cb?.(null,true))};
  vi.stubGlobal("socket",bus);
  vi.stubGlobal("onPageSocket",(id,cb)=>{hooks[id]=cb;});
  vi.stubGlobal("lastNp",{playback_id:"one",now_playing_user:"Jo"});
  vi.stubGlobal("getUserCookie",()=>"Jo");
  vi.stubGlobal("clubFamily",{operator:()=>"Jo"});
  document.body.innerHTML=markup+'<section id="phone-guide"></section>';
  const guide=document.getElementById("phone-guide"), panel=document.getElementById("geek-mode");
  guide.update=vi.fn();
  const call=vi.fn(async()=>({id:"ticket"}));
  const update=window.initGeekPhone(call,vi.fn());
  const q=s=>panel.querySelector(s);
  const signal=event=>hooks.geek({event,id:"ticket",stats:{low:57,high:69,favorite:57,count:3,hold:37,total:65}});
  update({mine:"one",ready:true,enabled:true});
  return {hooks,guide,bus,panel,call,q,signal,update};
}
afterEach(()=>{
  document.getElementById("geek-mode")?.cleanup();
  document.body.replaceChildren();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("keeps the singer's data out of the guide and hides it behind Reveal until it expires",async()=>{
  const {guide,q,signal,call}=setup();
  expect(q("input").checked).toBe(false);
  expect(call).not.toHaveBeenCalled();
  await q("[data-geek-start]").onclick();
  expect(call.mock.lastCall[2]).toEqual({acting_as:"Jo",play:"one",language:"en",show:false});
  signal("live");
  expect(guide.update.mock.lastCall[0].geek.controls).toContain("Stop & discard");
  signal("result");
  expect(q(".geek-card")).toBeNull();
  expect(guide.update.mock.lastCall[0].geek.controls).toContain("Reveal for Jo");
  q("[data-geek-reveal]").click();
  expect(q(".geek-card").textContent).toContain("A3–A4");
  expect(JSON.stringify(guide.update.mock.calls)).not.toContain("A3");
  await vi.advanceTimersByTimeAsync(90001);
  expect(q(".geek-card")).toBeNull();
  expect(q("[data-geek-reveal]").hidden).toBe(true);
});

it("asks a different operator to confirm, then drops consent on handoff",async()=>{
  const {call,panel,q,bus}=setup();
  vi.stubGlobal("clubFamily",{operator:()=>"Parent"});
  vi.stubGlobal("confirm",vi.fn(()=>false));
  q("input").checked=true;
  await q("[data-geek-start]").onclick();
  expect(call).not.toHaveBeenCalled();
  confirm.mockReturnValue(true);
  await q("[data-geek-start]").onclick();
  expect(call.mock.lastCall[2].show).toBe(true);
  vi.stubGlobal("getUserCookie",()=>"Parent");
  panel.update(lastNp);
  expect(bus.emit).toHaveBeenLastCalledWith("geek_signal",{event:"stop",id:"ticket"});
  expect(panel.hidden).toBe(true);
  expect(q("input").checked).toBe(false);
});

it("never begins if permission arrived after the song or screen changed",async()=>{
  const {call,panel,q,bus}=setup();
  let authorize;
  call.mockImplementationOnce(()=>new Promise(resolve=>{authorize=resolve;}));
  const waiting=q("[data-geek-start]").onclick();
  panel.update({playback_id:"two"});
  authorize({id:"old"});
  await waiting;
  expect(bus.emit).not.toHaveBeenCalled();
  expect(panel.hidden).toBe(true);
});
