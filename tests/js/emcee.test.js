import {it, expect, vi, afterEach} from "vitest";
import "../../pikaraoke/static/emcee.js";

const options={enabled:true,names:false,style:"sports",language:"duo",volume:65};
const voices=[{lang:"en-US",localService:false,default:true},
  {lang:"es-MX",localService:true},{lang:"en-AU",localService:true}];
function setup(pool=voices,bus=null) {
  vi.useFakeTimers();
  document.body.innerHTML='<audio id="background-music"></audio><div id="party" class="lobby"></div><div id="score" hidden></div>';
  const root=document.querySelector("#party");
  vi.stubGlobal("SpeechSynthesisUtterance",class {constructor(text) {this.text=text;}});
  const synth={getVoices:()=>pool,cancel:vi.fn(),speak:vi.fn(line=>line.onstart())};
  vi.stubGlobal("speechSynthesis",synth);
  const mc=window.initClubEmcee(bus,root);
  return {synth,root,mc,music:document.querySelector("audio"),current:()=>synth.speak.mock.lastCall[0]};
}
afterEach(()=>{
  document.body.replaceChildren();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("stays silent by default, never uses a remote voice and restores the music",()=>{
  const {synth,root,mc,music,current}=setup();
  expect(mc.introduce("Sam")).toBe(false);
  mc.configure(options);
  expect(mc.introduce("Sam")).toBe(true);
  expect(current().text).not.toContain("Sam");
  expect(current().voice).toBe(voices[2]);
  expect(current().volume).toBe(.65);
  expect(music.muted).toBe(true);
  expect(root.querySelector(".emcee-live").hidden).toBe(false);
  current().onend();
  expect(music.muted).toBe(false);
  mc.configure({...options,names:true});
  mc.introduce("Sam [clap]");
  expect(current().lang).toBe("es-MX");
  expect(current().text).toContain("Sam");
  expect(current().text).not.toContain("[");
  vi.advanceTimersByTime(9500);
  expect(synth.cancel).toHaveBeenCalledOnce();
  expect(root.querySelector(".emcee-live").hidden).toBe(true);
  expect(music.muted).toBe(false);
});

it("skips a missing local language and never unmutes an already muted player",()=>{
  const {synth,mc,music,current}=setup(voices.slice(0,2));
  mc.configure(options);
  expect(mc.introduce("Private")).toBe(false);
  expect(synth.speak).not.toHaveBeenCalled();
  music.muted=true;
  mc.award({title:"Premio",name:"Private",lang:"es",line:"¡Bravo!"});
  expect(current().text).not.toContain("Private");
  current().onend();
  expect(music.muted).toBe(true);
});

it("only the elected screen speaks and stops immediately for play, games or disconnect",async()=>{
  const hooks={};
  const bus={connected:true,on:(id,cb)=>hooks[id]=cb,emit:vi.fn()};
  const {synth,mc,root,music}=setup(voices,bus);
  expect(bus.emit).toHaveBeenCalledWith("emcee_ready",{visible:true,en:true,es:true,status:"ready"});
  mc.configure(options);
  expect(mc.introduce("A")).toBe(false);
  hooks.emcee_role(true);
  mc.introduce("A");
  root.hidden=true;
  await Promise.resolve();
  expect(music.muted).toBe(false);
  expect(synth.cancel).toHaveBeenCalledOnce();
  root.hidden=false;
  root.classList.add("game-night");
  hooks.emcee_test(options);
  expect(synth.speak).toHaveBeenCalledOnce();
  root.classList.remove("game-night");
  mc.introduce("B");
  hooks.disconnect();
  expect(synth.cancel).toHaveBeenCalledTimes(2);
  expect(music.muted).toBe(false);
  expect(mc.introduce("C")).toBe(false);
});

it("a bilingual voice check is one shot even when speech is disabled",()=>{
  const {mc,synth,current}=setup();
  mc.test(options);
  expect(current().lang).toBe("en-AU");
  current().onend();
  expect(current().lang).toBe("es-MX");
  current().onend();
  mc.joke("Silent","en");
  expect(synth.speak).toHaveBeenCalledTimes(2);
});
