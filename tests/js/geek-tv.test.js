import {it,vi,expect,afterEach} from "vitest";
import "../../pikaraoke/static/geek.js";
import "../../pikaraoke/static/geek-tv.js";

function rig() {
  vi.useFakeTimers();
  vi.stubGlobal("isSecureContext",true);
  const hooks={}, track={stop:vi.fn()};
  const stream={getTracks:()=>[track],getAudioTracks:()=>[track]};
  const getUserMedia=vi.fn(async()=>stream);
  vi.stubGlobal("navigator",{mediaDevices:{getUserMedia}});
  const samples=vi.fn(frame=>{
    for(let i=0;i<frame.length;i++) frame[i]=.2*Math.sin(i*2*Math.PI*440/48000);
  });
  const close=vi.fn(async()=>{});
  vi.stubGlobal("AudioContext",class {
    sampleRate=48000;
    state="running";
    get currentTime(){return performance.now()/1000;}
    resume=async()=>{};
    close=close;
    createMediaStreamSource=()=>({connect:vi.fn()});
    createAnalyser=()=>({getFloatTimeDomainData:samples});
  });
  const bus={connected:true,on:(e,fn)=>hooks[e]=fn,timeout:()=>bus,emit:vi.fn((_name,data,cb)=>cb?.(null,true))};
  const badge=document.createElement("button"), video=new EventTarget();
  Object.assign(video,{paused:false,ended:false,readyState:4});
  Object.defineProperty(video,"currentTime",{get:()=>performance.now()/1000});
  const tv=window.initGeekTV(bus,video,()=>"song",badge);
  const begin=(extra={})=>hooks.geek({event:"begin",id:"session",play:"song",show:true,...extra});
  return {tv,bus,video,hooks,badge,track,samples,begin,stream,getUserMedia,close};
}

afterEach(()=>{
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("asks only during the consented turn, sends six totals and ends the mic before scoring",async()=>{
  const {tv,bus,badge,track,begin,getUserMedia,close}=rig();
  begin({play:"other"});
  expect(getUserMedia).not.toHaveBeenCalled();
  begin();
  await vi.advanceTimersByTimeAsync(2200);
  expect(getUserMedia).toHaveBeenCalledOnce();
  expect(getUserMedia.mock.calls[0][0].video).toBe(false);
  expect(badge.textContent).toContain("Mic live");
  const report=tv.finish("song",true,true);
  expect(track.stop).toHaveBeenCalledOnce();
  expect(close).toHaveBeenCalledOnce();
  expect(badge.hidden).toBe(true);
  const result=await report;
  expect(result.stats.favorite).toBe(69);
  expect(Object.keys(result.stats).length).toBe(6);
  expect(bus.emit.mock.lastCall[1].stats).toEqual(result.stats);
  expect(tv.finish("song",true,true)).toBeNull();
});

it.each([[false,true],[true,false]])("keeps private or score-disabled results off TV",async(show,points)=>{
  const {tv,bus,begin}=rig();
  begin({show});
  await vi.advanceTimersByTimeAsync(1800);
  expect(await tv.finish("song",true,points)).toBeNull();
  expect(bus.emit.mock.lastCall[1].event).toBe("result");
});

it("releases hardware during pauses, separates holds and discards quiet turns",async()=>{
  const {video,tv,bus,track,begin,getUserMedia}=rig();
  begin();
  await vi.advanceTimersByTimeAsync(500);
  video.dispatchEvent(new Event("pause"));
  expect(track.stop).toHaveBeenCalledOnce();
  await vi.advanceTimersByTimeAsync(1200);
  video.dispatchEvent(new Event("playing"));
  await vi.advanceTimersByTimeAsync(500);
  expect(getUserMedia).toHaveBeenCalledTimes(2);
  expect(tv.finish("song",true,true)).toBeNull();
  expect(bus.emit.mock.lastCall[1].event).toBe("quiet");
});

it.each(["skip","restart","disconnect","expiry","stop","name","badge"])("drops the microphone and never scores after %s",async reason=>{
  const {video,tv,hooks,track,badge,begin}=rig();
  begin();
  await vi.advanceTimersByTimeAsync(1650);
  if(reason==="expiry") await vi.advanceTimersByTimeAsync(6000);
  else if(reason==="stop") hooks.geek({event:"stop",id:"session"});
  else if(reason==="name") tv.update({playback_id:"song",now_playing_user:"New"});
  else if(reason==="badge") badge.click();
  else hooks[reason]();
  expect(track.stop).toHaveBeenCalledOnce();
  video.dispatchEvent(new Event("playing"));
  expect(tv.finish("song",true,true)).toBeNull();
});

it("stops a late permission grant even when the singer has already left",async()=>{
  const {tv,begin,stream,hooks,getUserMedia,track,samples}=rig();
  let grant;
  getUserMedia.mockImplementationOnce(()=>new Promise(resolve=>{grant=resolve;}));
  begin();
  hooks.skip();
  grant(stream);
  await vi.advanceTimersByTimeAsync(50);
  expect(track.stop).toHaveBeenCalledOnce();
  expect(samples).not.toHaveBeenCalled();
  expect(tv.finish("song",true,true)).toBeNull();
});

it("reports a permission denial without interfering with the karaoke player",async()=>{
  const {tv,bus,begin,getUserMedia}=rig();
  getUserMedia.mockRejectedValueOnce(new Error("blocked"));
  begin();
  await vi.advanceTimersByTimeAsync(50);
  expect(bus.emit.mock.lastCall[1].event).toBe("blocked");
  expect(tv.finish("song",true,true)).toBeNull();
});
