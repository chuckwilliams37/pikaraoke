import { it, expect, vi, afterEach } from "vitest";
import $ from "jquery";
import "../../pikaraoke/static/party-guide.js";

afterEach(() => {
  $(document).off();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

it("runs embedded panels once per visit and retires listeners from the previous page", async () => {
  vi.stubGlobal("$", $);
  vi.stubGlobal("pikaraokeConfig", {basePath:""});
  vi.stubGlobal("setSessionRibbon",vi.fn());
  vi.stubGlobal("scrollTo",vi.fn());
  vi.stubGlobal("socket",{on:vi.fn(),off:vi.fn()});
  vi.stubGlobal("fetch",vi.fn(async()=>({
    ok:true,
    text:async()=>'<div class="box"><details class="box"></details><script>document.body.dataset.panels++;</script></div>'
  })));
  document.body.innerHTML='<div class="box"></div>';
  document.body.dataset.panels="0";
  await import("../../pikaraoke/static/spa-navigation.js");
  await new Promise(resolve=>$(resolve));
  for (let visit=1; visit<=3; visit++) {
    const signal=window.pageSignal(), handler=vi.fn();
    window.onPageSocket("family_game",handler);
    await window.spaNavigation.rerender();
    expect(signal.aborted).toBe(true);
    expect(window.pageSignal().aborted).toBe(false);
    expect(window.socket.off).toHaveBeenCalledWith("family_game",handler);
    expect(document.querySelector(".box script")).toBeNull();
    expect(Number(document.body.dataset.panels)).toBe(visit);
  }
});

it("links the guide to the singer picker, songbook and handoff without starting a song",()=>{
  vi.stubGlobal("isAdmin",false);
  vi.stubGlobal("getUserCookie",()=>"");
  vi.stubGlobal("ownsFocusSong",()=>false);
  document.body.innerHTML=`
    <div id="family-strip"><button id="family-select"></button></div>
    <button id="browse"></button>
    <button id="switch-for-turn">Switch to Diego</button>
    <details id="phone-guide"><small></small><section></section></details>`;
  window.initPartyGuide();
  const guide=document.getElementById("phone-guide");
  guide.update({np:{next_user:"Diego",up_next:"First Light",autoplay:false}});
  function open(label,id,navigate) {
    const dest=document.getElementById(id);
    dest.onclick=vi.fn();
    dest.scrollIntoView=vi.fn();
    const button=[...guide.querySelectorAll("button")].find(b=>b.textContent.includes(label));
    button.click();
    expect(dest.onclick).toHaveBeenCalledTimes(navigate?1:0);
    expect(dest.scrollIntoView).toHaveBeenCalledTimes(navigate?0:1);
  }
  open("Pick your singer","family-select",true);
  open("Add your song","browse",true);
  open("Switch to Diego","switch-for-turn",false);
});
