import {afterEach,it,expect,vi} from "vitest";
import "../../pikaraoke/static/club-live.js";
import "../../pikaraoke/static/party-guide.js";
import "../../pikaraoke/static/game-night.js";

afterEach(()=>{
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

it("bounds silent cheers at the edges and ignores stale, hidden and unknown reactions",()=>{
  vi.useFakeTimers();
  vi.stubGlobal("partyStage",{});
  vi.stubGlobal("matchMedia",()=>({matches:false}));
  const np={now_playing:"Song",playback_id:"B"};
  const show=(kind,play="B",hide=false)=>ClubLive.show({play,kind},np,hide);
  show("heart","A");
  show("<script>");
  show("fire","B",true);
  show("constructor");
  expect(document.body.children).toHaveLength(0);
  for(let i=0;i<30;i++) show("alien");
  expect(document.querySelectorAll(".cheer-burst")).toHaveLength(6);
  expect(document.querySelector("audio")).toBeNull();
  expect(document.querySelector("#cheer-layer").getAttribute("aria-hidden")).toBe("true");
  vi.advanceTimersByTime(2100);
  expect(document.querySelector(".cheer-burst")).toBeNull();
  vi.stubGlobal("matchMedia",()=>({matches:true}));
  for(let i=0;i<4;i++) show("heart");
  expect(document.querySelectorAll(".cheer-burst")).toHaveLength(2);
  expect(document.querySelector(".cheer-burst b")).toBeNull();
  ClubLive.show({},np);
  expect(document.querySelector(".cheer-burst")).toBeNull();
});

it("binds volunteer consent to the selected singer and never grants a locked guest a spin",()=>{
  vi.stubGlobal("getUserCookie",()=>"Sofía");
  const root=document.createElement("details");
  root.innerHTML='<summary></summary><div class="gn-panel"></div><div role="status"></div>';
  const send=vi.fn();
  const game={kind:"wheel",id:"1",wheel:"open",names:["<img>","Leo"],mode:"solo",winners:[0],bilingual:true,remaining:0};
  const draw=ClubGames.phone(root,send);
  draw({game,remote:false});
  expect(root.querySelector("img")).toBeNull();
  expect(root.querySelector(".wheel-winner").textContent).toBe("<img>");
  expect(root.querySelector("[data-spin]")).toBeNull();
  expect(root.querySelector("[data-move=volunteer]").textContent).toContain("Sofía");
  root.querySelector("[data-move=volunteer]").click();
  expect(send).toHaveBeenCalledWith({move:"volunteer",id:"1",wheel:"open"});
  draw({game:{...game,joined:true},remote:false});
  expect(root.querySelector("[data-move=withdraw]")).not.toBeNull();
  draw({game:{...game,mode:"duet",winners:[1,0],id:"2"},remote:true});
  expect(root.querySelector(".wheel-winner").textContent).toBe("Leo + <img>");
  expect(root.querySelector("[data-spin=duet]").disabled).toBe(false);
  expect(root.querySelector("[data-move=done]")).toBeNull();
  draw({game:{...game,mode:"challenge",id:"3",winners:[0],names:[]},remote:true});
  expect(root.querySelector(".wheel-winner").textContent).toContain("¡Listos!");
  expect(root.querySelector("[data-spin=duet]").disabled).toBe(true);
  expect(root.querySelector("[data-spin=challenge]").disabled).toBe(false);
});

it("exposes all four features through Home with distinct guest and host actions",()=>{
  vi.stubGlobal("getUserCookie",()=>"Sofía");
  vi.stubGlobal("isAdmin",false);
  vi.stubGlobal("ownsFocusSong",()=>true);
  document.body.innerHTML=`
    <details id="phone-guide"><small></small><section></section></details>
    <details id="party-ready"><button id="hold-next-song" data-break>Resume queue</button></details>
    <div id="audience"></div><div id="game-night"><button data-move>Volunteer</button></div>`;
  const guide=document.querySelector("#phone-guide");
  window.initPartyGuide();
  const party={active:true,reactions:true,remote:false,game:{kind:"wheel",pause:"song"}};
  guide.update({np:{now_playing:"Song",playback_id:"ABC"},party});
  expect(guide.textContent).toContain("Audience reactions");
  expect(guide.textContent).toContain("Ovni");
  expect(guide.textContent).toContain("Wheel of Destiny");
  expect(guide.textContent).toContain("Volunteer");
  expect(guide.textContent).not.toContain("Party readiness");
  guide.update({np:{party_break:true,up_next:"My Song",next_user:"Sofía",autoplay:false},
    party:{...party,host:true,ready:{},reactions:false}});
  expect(guide.textContent).toContain("Party readiness");
  expect(guide.textContent).toContain("Cheers are paused");
  expect(guide.textContent).not.toContain("Tap Start");
  const resume=document.getElementById("hold-next-song");
  resume.scrollIntoView=vi.fn();
  resume.onclick=vi.fn();
  [...guide.querySelectorAll("button")].find(el=>el.textContent.includes("Resume queue")).click();
  expect(document.querySelector("#party-ready").open).toBe(true);
  expect(resume.onclick).not.toHaveBeenCalled();
});
