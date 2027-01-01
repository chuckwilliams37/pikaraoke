import {it,expect,vi,afterEach} from "vitest";
import "../../pikaraoke/static/club-wipe.js";
import "../../pikaraoke/static/party-guide.js";

afterEach(()=>{
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

it("cuts under the crest exactly once and leaves immediately if interrupted",()=>{
  vi.useFakeTimers();
  vi.stubGlobal("matchMedia",()=>({matches:false}));
  const root=document.createElement("div"), swap=vi.fn();
  const finish=window.clubWipe(root,swap);
  expect(root.classList.contains("wiping")).toBe(true);
  expect(swap).not.toHaveBeenCalled();
  vi.advanceTimersByTime(501);
  expect(swap).toHaveBeenCalledTimes(1);
  finish();
  vi.advanceTimersByTime(2000);
  expect(swap).toHaveBeenCalledTimes(1);
  expect(root.children).toHaveLength(0);
  window.clubWipe(root,swap)();
  vi.advanceTimersByTime(2000);
  expect(swap).toHaveBeenCalledTimes(2);
  vi.stubGlobal("matchMedia",()=>({matches:true}));
  window.clubWipe(root,swap);
  expect(swap).toHaveBeenCalledTimes(3);
  expect(root.children).toHaveLength(0);
});

it("updates phone guidance when control, queue, voting and photo access change",()=>{
  vi.stubGlobal("isAdmin",false);
  vi.stubGlobal("getUserCookie",()=>"Kay");
  vi.stubGlobal("ownsFocusSong",u=>u==="Kay");
  document.body.innerHTML='<details id="phone-guide"><small></small><section></section></details>';
  window.initPartyGuide();
  const guide=document.querySelector("#phone-guide");
  const party={active:true,remote:false,joined:false};
  guide.update({np:{next_user:"Kay",up_next:"Test",autoplay:false},party});
  expect(guide.textContent).toContain("Tap Start");
  expect(guide.textContent).toContain("Remote locked");
  expect(guide.textContent).not.toContain("Host desk");
  guide.update({np:{next_user:"<img>",up_next:"Test",autoplay:true},
    party:{...party,remote:true,joined:true,others:{},voting:true},gallery:{enabled:true}});
  expect(guide.textContent).toContain("Starting automatically");
  expect(guide.querySelector("img")).toBeNull();
  expect(guide.textContent).toContain("Air guitar live");
  expect(guide.textContent).toContain("Share a selfie");
  guide.update({videos:{enabled:true}});
  expect(guide.textContent).toContain("Share a video");
  guide.update({videos:{enabled:false}});
  expect(guide.textContent).not.toContain("Share a video");
  expect(guide.textContent).toContain("Guest video uploads closed");
  guide.update({np:{now_playing:"Test",now_playing_user:"Kay"},party,gallery:{enabled:false}});
  expect(guide.textContent).toContain("Your playback controls");
  expect(guide.textContent).not.toContain("Share a selfie");
});

it("keeps the cut synchronized at all speeds and clears the overlay for lyrics",()=>{
  vi.useFakeTimers();
  vi.stubGlobal("matchMedia",()=>({matches:false}));
  vi.stubGlobal("partyStage",{});
  for(const ms of [750,1500,2000]){
    const stage=document.createElement("div"), swap=vi.fn();
    window.clubWipe.speed(ms);
    window.clubWipe(stage,swap);
    expect(stage.querySelectorAll("b span")).toHaveLength(24);
    vi.advanceTimersByTime(ms*.32-1);
    expect(swap).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(swap).toHaveBeenCalledOnce();
    vi.advanceTimersByTime(ms);
    expect(stage.childElementCount).toBe(0);
    window.clubWipe.sting(true);
    expect(document.querySelector(".club-wipe")).not.toBeNull();
    window.clubWipe.clear();
    expect(document.querySelector(".club-wipe")).toBeNull();
  }
  window.clubWipe.speed(0);
  window.clubWipe.speed(9999);
  const swap=vi.fn();
  window.clubWipe(document.body,swap);
  expect(swap).toHaveBeenCalledOnce();
  expect(document.querySelector(".club-wipe")).toBeNull();
  window.clubWipe.speed(1500);
});

it("searches live options, opens nested controls safely and drops access on lock",async()=>{
  await import("../../pikaraoke/static/game-night.js");
  vi.stubGlobal("getUserCookie",()=>"Alex");
  vi.stubGlobal("isAdmin",true);
  document.body.innerHTML=`
  <details id="phone-guide"><small></small><input type="search"><p role="status"></p><section></section></details>
  <details id="tv-remote"><button data-wipe="750">0.75 s</button><button data-command="new">New show effect</button></details>
  <details id="party-tools"><details id="emcee-booth"><summary>Voice</summary><button>Mute now</button></details></details>
  <div id="host-desk"><button>Draft with ChatGPT</button></div>`;
  const guide=document.querySelector("#phone-guide"), q=guide.querySelector("input");
  const party={active:true,host:true,remote:true,seasons:{christmas:"Christmas"},voice:{enabled:false}};
  document.querySelector("#emcee-booth").scrollIntoView=vi.fn();
  const test=vi.fn();
  document.querySelector("#emcee-booth button").onclick=test;
  window.initPartyGuide();
  guide.update({np:{},party});
  for(const label of ["Critter Quest","Picture Bingo","Freeze Dance","Mystery Challenge",
      "Christmas","0.75 s","New show effect","Draft with ChatGPT","Mute now"]){
    expect(guide.textContent).toContain(label);
  }
  q.value="mute";q.dispatchEvent(new Event("input"));
  const matches=guide.querySelectorAll("section > button:not([hidden])");
  expect(matches).toHaveLength(1);
  matches[0].click();
  expect(document.querySelector("#emcee-booth").open).toBe(true);
  expect(document.querySelector("#party-tools").open).toBe(true);
  expect(test).not.toHaveBeenCalled();
  guide.update({party:{...party,host:false,remote:false}});
  expect(guide.textContent).not.toContain("Draft with ChatGPT");
  expect(guide.textContent).not.toContain("0.75 s");
  expect(guide.textContent).toContain("No matching options");
});
