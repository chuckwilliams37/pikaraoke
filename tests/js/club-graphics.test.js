import {afterEach, expect, it, vi} from "vitest";
import "../../pikaraoke/static/graphics-scenes.js";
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
  const start=(scene=8)=>handlers.graphics_start({height:720,id:"abc",scene});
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
  for(let i=0;i<15;i++){
    const api=new URL(frame().src).searchParams.get("api");
    const n=passes[api]??0;
    passes[api]=n+1;
    send({done:true,width:1280,height:720,first:[80,60,140][n],p95:24,fps:[59,24,45][n]});
  }
  expect(passes).toEqual({gl:3,blood:3,gpu:3,cherry_gl:3,cherry_gpu:3});
  const row={first:80,p95:24,fps:45};
  expect(reports.at(-1)).toEqual({id:"abc",status:"complete",steps:15,fallback:false,results:{gl:row,blood:row,gpu:row,cherry_gl:row,cherry_gpu:row}});
  expect(frame()).toBeNull();
  expect(resume).toHaveBeenCalledOnce();
});

it("skips missing GPU engines, rejects wrong sizes, and respects motion changes",()=>{
  const {start,frame,send,reports,motion,handlers}=tv({gpu:false});
  start();
  send({done:true,width:640,height:360,first:1,p95:1,fps:1});
  expect(frame().src).toContain("/cherry/index.html?api=cherry_gl");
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

it("moves from cherry3d WebGPU to cherry3d GL and then Three.js, retrying on request",()=>{
  const {frame,send,reports}=tv();
  graphics.select("cherry_gpu");
  graphics.orbit();
  expect(frame().src).toContain("/cherry/index.html?api=cherry_gpu&live=1");
  send({error:"lost"});
  expect(frame().src).toContain("/cherry/index.html?api=cherry_gl&live=1");
  send({ready:true});
  expect(reports.at(-1)).toMatchObject({engine:"cherry_gl",reason:"lost"});
  send({error:"failed"});
  expect(frame().src).toContain("/three/index.html?api=gl");
  graphics.leave();
  graphics.orbit();
  expect(frame().src).toContain("/three/index.html?api=gl");
  graphics.select("cherry_gpu",true);
  vi.advanceTimersByTime(801);
  expect(frame().src).toContain("api=cherry_gpu");
});

it("keeps both GL engines available on a TV without WebGPU",()=>{
  const {frame,send,reports,start}=tv({gpu:false});
  graphics.select("cherry_gpu");
  graphics.orbit();
  send({ready:true});
  expect(reports.at(-1)).toMatchObject({engine:"cherry_gl",reason:"unavailable"});
  start();
  for(let i=0;i<6;i++){
    expect(frame().src).toMatch(/api=(gl|cherry_gl)$/);
    send({done:true,width:1280,height:720,first:80,p95:20,fps:55});
  }
  const last=reports.at(-1);
  expect(last.status).toBe("complete");
  expect(Object.keys(last.results).sort()).toEqual(["cherry_gl","gl"]);
});

it("skips a cherry3d GPU pass that silently switched API and keeps the GL row",()=>{
  const {frame,send,reports,start}=tv();
  start();
  let attempted=0;
  for(let i=0;i<13;i++){
    if(frame().src.endsWith("api=cherry_gpu")){
      attempted++;
      send({error:"unavailable"});
    }else send({done:true,width:1280,height:720,first:80,p95:20,fps:55});
  }
  expect(attempted).toBe(1);
  expect(reports.at(-1).results.cherry_gpu).toBeUndefined();
  expect(reports.at(-1).results.cherry_gl.fps).toBe(55);
});

it("keeps an unchanged TV registered while it is visible",()=>{
  const {reports}=tv();
  graphics.state("stage");
  vi.advanceTimersByTime(8000);
  expect(reports).toHaveLength(3);
  expect(reports.at(-1)).toMatchObject({engine:"stage",visible:true,idle:true});
});

it.each([0,1,2,3,4,5,6,7,9])("times the actual scene %i on the three supported backends",scene=>{
  const {start,frame,send,reports}=tv();
  start(scene);
  const passes={};
  for(let i=0;i<9;i++){
    const url=new URL(frame().src), api=url.searchParams.get("api");
    expect(url.searchParams.get("scene")).toBe(String(scene));
    expect(url.searchParams.has("actual")).toBe(false);
    expect(url.pathname).toContain(api==="gl"?"/stage/":"/cherry/");
    passes[api]=(passes[api]||0)+1;
    send({done:true,width:1280,height:720,first:80,p95:20,fps:60});
  }
  expect(passes).toEqual({gl:3,cherry_gl:3,cherry_gpu:3});
  expect(reports.at(-1)).toMatchObject({status:"complete",steps:9});
});

it("resumes the same original world after a blank frame and isolates per-scene failures",()=>{
  const {frame,send}=tv();
  const classic=vi.fn();
  graphics.select("cherry_gpu");
  graphics.world(6,classic);
  expect(frame().src).toContain("api=cherry_gpu&scene=6");
  send({error:"blank"});
  expect(frame().src).toContain("api=cherry_gl&scene=6");
  send({error:"lost"});
  expect(classic).toHaveBeenCalledOnce();
  expect(frame()).toBeNull();
  graphics.leave();
  graphics.world(7,classic);
  expect(frame().src).toContain("api=cherry_gpu&scene=7");
});

it("keeps real score power live across the reveal and removes the frame on stop",()=>{
  tv();
  const panel=document.createElement("div");
  document.body.append(panel);
  expect(graphics.score.show(panel,0)).toBe(true);
  const frame=panel.querySelector("iframe");
  expect(frame.src).toContain("api=cherry_gl&scene=9&live=1&actual=1");
  expect(frame.dataset.power).toBe("0");
  graphics.score.show(panel,.97);
  graphics.season("christmas");
  expect(frame.dataset.power).toBe("0.97");
  expect(frame.dataset.season).toBe("christmas");
  expect(frame.isConnected).toBe(true);
  graphics.score.stop();
  expect(frame.isConnected).toBe(false);
});

it("reports a Three.js celebration and keeps benchmarks out of a real score",()=>{
  const {reports,start}=tv();
  vi.stubGlobal("concert",vi.fn(()=>true));
  const panel=document.createElement("div");
  graphics.select("three");
  expect(graphics.score.show(panel,0)).toBe(true);
  expect(reports.at(-1)).toMatchObject({engine:"stage",scene:9,idle:false});
  start(0);
  expect(reports.at(-1).status).toBe("interrupted");
  graphics.score.show(panel,.97);
  expect(window.concert).toHaveBeenLastCalledWith(panel,-1,.97);
  graphics.score.stop();
  expect(reports.at(-1)).toMatchObject({engine:"idle",scene:null,idle:true});
});

it("uses a native Three.js stage directly on request",()=>{
  const {frame}=tv();
  graphics.select("three");
  expect(graphics.world(2,vi.fn())).toBe(false);
  expect(frame()).toBeNull();
});

it("keeps the TV reserved for all 96 passes and reports one ordered batch",()=>{
  const {handlers,frame,send,reports,resume}=tv();
  handlers.graphics_start({id:"all",all:true,scene:0,height:720});
  for(let scene=0;scene<10;scene++){
    for(let pass=0;pass<(scene===8?15:9);pass++){
      const url=new URL(frame().src);
      expect(Number(url.searchParams.get("scene")??8)).toBe(scene);
      expect(resume).not.toHaveBeenCalled();
      send({done:true,width:1280,height:720,first:80,p95:20,fps:60-scene,
        fallback:url.searchParams.get("api")==="cherry_gpu"});
    }
  }
  const progress=reports.filter(r=>r.status==="running");
  expect(progress.map(r=>r.steps)).toEqual(Array.from({length:96},(_,i)=>i));
  expect(reports.filter(r=>r.status==="complete")).toHaveLength(1);
  const result=reports.at(-1);
  expect(result).toMatchObject({id:"all",status:"complete",steps:96});
  expect(result.batch).toHaveLength(10);
  result.batch.forEach((slot,i)=>{
    expect(slot.results.gl.fps).toBe(60-i);
    expect(slot.software).toEqual(["cherry_gpu"]);
  });
  expect(resume).toHaveBeenCalledOnce();
});

it("advances past an unsupported scene and discards partial results on Stop",()=>{
  const {handlers,frame,send,reports,resume}=tv({gpu:false});
  handlers.graphics_start({id:"all",all:true,height:720});
  send({error:"blank"});
  send({error:"lost"});
  expect(frame().src).toContain("scene=1");
  expect(reports.at(-1)).toMatchObject({steps:9,status:"running"});
  handlers.graphics_stop("all");
  expect(reports.at(-1)).toEqual({id:"all",status:"stopped",steps:9});
  expect(frame()).toBeNull();
  expect(resume).toHaveBeenCalledOnce();
});

it("uses saved Auto picks across worlds, Orbit and Lucky Points and honors overrides",()=>{
  const {frame,send}=tv();
  graphics.configure({renderer:"auto",autoRenderers:{0:"gl",2:"cherry_gpu",4:"blood",8:"gpu",9:"gl"}});
  const classic=vi.fn();
  expect(graphics.world(0,classic)).toBe(false);
  graphics.leave();
  graphics.world(2,classic);
  expect(frame().src).toContain("api=cherry_gpu&scene=2");
  send({error:"lost"});
  expect(frame().src).toContain("api=cherry_gl&scene=2");
  graphics.leave();
  graphics.world(4,classic);
  expect(frame().src).toContain("api=cherry_gl&scene=4");
  graphics.leave();
  graphics.orbit();
  expect(frame().src).toContain("/three/index.html?api=gpu");
  graphics.leave();
  vi.stubGlobal("concert",vi.fn(()=>true));
  const panel=document.createElement("div");
  graphics.score.show(panel,.72);
  expect(window.concert).toHaveBeenCalledWith(panel,-1,.72);
  graphics.score.stop();
  graphics.select("cherry_gl");
  graphics.world(0,classic);
  expect(frame().src).toContain("api=cherry_gl&scene=0");
  graphics.leave();
  graphics.select("auto");
  expect(graphics.world(0,classic)).toBe(false);
});
