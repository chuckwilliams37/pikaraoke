import {afterEach, expect, it, vi} from "vitest";
import "../../pikaraoke/static/graphics-tv.js";

let graphics;
function tv({gpu=true}={}) {
  vi.useFakeTimers();
  const motion=Object.assign(new EventTarget(),{matches:false});
  vi.stubGlobal("matchMedia",()=>motion);
  vi.stubGlobal("isSecureContext",true);
  Object.defineProperty(navigator,"gpu",{configurable:true,value:gpu?{requestAdapter:vi.fn()}:undefined});
  const root=document.createElement("div");
  document.body.append(root);
  const handlers={}, reports=[];
  const socket={connected:true,on:(key,fn)=>handlers[key]=fn,emit:(_,data)=>reports.push(data)};
  const resume=vi.fn(),preview=vi.fn(()=>graphics.orbit());
  graphics=window.createClubGraphics({socket,root,base:"/club",idle:()=>true,detach:vi.fn(),preview,resume});
  const frame=()=>root.querySelector("iframe");
  const send=(data,origin=location.origin,source=frame().contentWindow)=>window.dispatchEvent(
    new MessageEvent("message",{origin,source,data:{clubOrbit:true,...data}}));
  const start=()=>handlers.graphics_start({height:720,id:"abc"});
  return {motion,handlers,reports,resume,preview,frame,send,start};
}

afterEach(()=>{
  graphics.leave();
  document.body.replaceChildren();
  delete navigator.gpu;
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("previews the final selection and drops to WebGL without WebGPU",()=>{
  const {frame,preview}=tv({gpu:false});
  graphics.select("three",true);
  vi.advanceTimersByTime(1);
  graphics.select("auto",true);
  graphics.select("blood",true);
  vi.advanceTimersByTime(801);
  expect(preview).toHaveBeenCalledTimes(2);
  expect(graphics.mode).toBe("blood");
  expect(frame().src).toContain("/club/static/renderers/three/index.html?api=gl&live=1");
});

it("ignores foreign and stale messages, retries GL on device loss and restores the stage on timeout",()=>{
  const {frame,send,resume,reports}=tv();
  graphics.orbit();
  const old=frame().contentWindow;
  send({error:"failed"},"https://example.org");
  expect(frame().src).toContain("api=blood");
  send({ready:true});
  expect(reports.at(-1).engine).toBe("blood");
  send({error:"lost"});
  send({error:"lost"},location.origin,old);
  expect(frame().src).toContain("api=gl");
  send({ready:true});
  expect(reports.at(-1)).toMatchObject({engine:"gl",reason:"lost"});
  vi.advanceTimersByTime(3800);
  expect(frame()).toBeNull();
  expect(resume).toHaveBeenCalledOnce();
});

it("drops resolution before abandoning a slow device",()=>{
  const {frame,send}=tv();
  vi.stubGlobal("innerHeight",1080);
  graphics.orbit();
  expect(frame().height).toBe("720");
  send({ready:true,slow:true});
  expect(frame().height).toBe("360");
  send({ready:true,slow:true});
  expect(frame().src).toContain("api=gl");
});

it("runs three passes for each available engine and reports only medians",()=>{
  const {start,frame,send,reports,resume}=tv();
  start();
  const passes={};
  for(let i=0;i<9;i++){
    const api=new URL(frame().src).searchParams.get("api");
    const n=passes[api]??0;
    passes[api]=n+1;
    send({done:true,width:1280,height:720,first:[80,60,140][n],p95:24,fps:[59,24,45][n]});
  }
  expect(passes).toEqual({gl:3,blood:3,gpu:3});
  const row={first:80,p95:24,fps:45};
  expect(reports.at(-1)).toEqual({id:"abc",status:"complete",steps:9,fallback:false,results:{gl:row,blood:row,gpu:row}});
  expect(frame()).toBeNull();
  expect(resume).toHaveBeenCalledOnce();
});

it("skips missing GPU engines, rejects wrong sizes, and respects motion changes",()=>{
  const {start,frame,send,reports,motion,handlers}=tv({gpu:false});
  start();
  send({done:true,width:640,height:360,first:1,p95:1,fps:1});
  expect(reports.at(-1).status).toBe("unsupported");
  start();
  handlers.graphics_stop("old");
  expect(graphics.testing).toBe(true);
  motion.matches=true;
  motion.dispatchEvent(new Event("change"));
  expect(graphics.testing).toBe(false);
  expect(reports.some(r=>r.status==="interrupted")).toBe(true);
  expect(graphics.orbit()).toBe(false);
  expect(frame()).toBeNull();
});

it("releases the device on disconnect and never restarts an interrupted run",()=>{
  const {start,frame,handlers,resume}=tv();
  start();
  handlers.disconnect();
  handlers.connect();
  vi.advanceTimersByTime(60000);
  expect(frame()).toBeNull();
  expect(graphics.testing).toBe(false);
  expect(resume).toHaveBeenCalledOnce();
});

it("can select Three.js WebGPU explicitly and recover with its WebGL backend",()=>{
  const {frame,send}=tv();
  graphics.select("gpu");
  graphics.orbit();
  expect(frame().src).toContain("/three/index.html?api=gpu");
  send({error:"lost"});
  expect(frame().src).toContain("/three/index.html?api=gl");
});
