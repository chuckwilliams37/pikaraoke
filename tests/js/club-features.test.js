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
  guide.update({np:{now_playing:"Test",now_playing_user:"Kay"},party,gallery:{enabled:false}});
  expect(guide.textContent).toContain("Your playback controls");
  expect(guide.textContent).not.toContain("Share a selfie");
});
