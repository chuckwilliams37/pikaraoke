// Club Orbit for cherry3d. The SDK drives the WebGL2/WebGPU command streams.
import {createScene} from "./sdk/api.js";
import {world} from "./worlds.js";
import {sample,scene} from "../stage-pass.js";
import {due, error, frame} from "../probe.js";

const tau = Math.PI * 2;
const canvas = document.querySelector("canvas");
const gpu = new URLSearchParams(location.search).get("api") === "cherry_gpu";
const backend = gpu ? "webgpu" : "webgl2";

// A shared indexed torus. Wrap both seams to fit the SDK's custom index buffer.
function torus() {
  const positions=[], normals=[], indices=[];
  for (let i=0;i<128;i++) {
    const u=tau*i/128, x=Math.cos(u), y=Math.sin(u);
    for(let j=0;j<8;j++) {
      const v=tau*j/8, c=Math.cos(v), s=Math.sin(v);
      const a=i*8+j, b=((i+1)%128)*8+j, delta=(j+1)%8-j;
      positions.push(x*(1+.008*c),y*(1+.008*c),.008*s);
      normals.push(x*c,y*c,s);
      indices.push(a,b,a+delta,b,b+delta,a+delta);
    }
  }
  return {custom:{positions,normals,indices}};
}

// Pinned cherry3d web ABI, examples/web-runtime/prims.blood. Each instanced
// point has 16 floats. Regain the view if a wasm allocation grows memory.
function starfield(app) {
  const count=5000, {bridge}=app, base=16925760;
  let seed=701, points;
  const rand=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
  function view() {
    return new Float32Array(bridge.exports.memory.buffer,bridge.state.db+base,count*16);
  }
  points=view();
  for(let i=0;i<count;i++){
    const z=rand()*84+4, r=(z+15)*.8;
    const temp=rand(), size=(.35+1.3*rand()**4)*innerHeight/720;
    points.set([(rand()*2-1)*r*1.6,(rand()*2-1)*r,-z,size,size,0,0,4,
      .36+temp*.95,.53+temp*.56,1.6-temp*.82,1,0,0,0,0],i*16);
  }
  app.si()[8251]=count;
  const initial=points.slice();
  return t=>{
    if(!points.byteLength)points=view();
    const c=Math.cos(t*.011),s=Math.sin(t*.011);
    for(let j=0;j<initial.length;j+=16){
      points[j]=initial[j]*c-initial[j+1]*s;
      points[j+1]=initial[j]*s+initial[j+1]*c;
      const glow=1.4+.9*Math.sin(t+initial[j+2]);
      for(let k=8;k<=10;k++)points[j+k]=initial[j+k]*glow;
    }
    app.si()[8284]|=2;
  };
}

function orbit(app){
  const sky=app.mesh({plane:[250,160],position:[0,0,-119],color:[10,innerHeight,0]});
  const globe=app.mesh({sphere:[2.3,32,22],color:[12,innerHeight,0]});
  const geometry=app.geometry(torus());
  const rings=Array.from({length:14},(_,i)=>{
    const r=2.95+.107*i;
    return app.mesh({geometry,scale:[r,r,r]});
  });
  const stars=starfield(app);
  return t=>{
    const center=[5.3+Math.cos(t*.62)*.85,2.35+Math.sin(t*.75)*.65,0];
    sky.setColor([10,innerHeight,t,1]);
    globe.position=center;
    globe.setColor([12,innerHeight,t,1]);
    const tilt=1.28+.25*Math.cos(t*.81), spin=.36+.21*Math.sin(t*.54);
    const a=Math.cos(spin), b=Math.sin(spin), c=Math.cos(tilt), s=Math.sin(tilt);
    rings.forEach((ring,i)=>{
      const r=2.95+.107*i, f=i/13, pulse=1.05+.45*Math.sin(2*t+i);
      ring.matrix=[a*r,b*r,0,0,-b*c*r,a*c*r,s*r,0,b*s*r,-a*s*r,c*r,0,...center,1];
      ring.setColor([(.03+.97*f)*pulse,(.82-.52*f)*pulse,(1-.98*f)*pulse,1]);
    });
    stars(t);
  };
}

async function run(){
  const app=await createScene(canvas,{
    wasmUrl:new URL("./sdk/cherry3d-web.wasm",import.meta.url),
    backend,autoStart:false,
    camera:{position:[0,1.5,15],target:[0,1.5,0],fov:50*Math.PI/180,near:.1,far:250},
    light:{ambient:[1,1,1],direction:[0,0,1],color:[0,0,0],clear:[.002,.004,.024]},
    post:{hdr:true,bloom:true,fxaa:true,tonemap:"neutral",bloomThreshold:scene===8?.65:1.05,bloomStrength:scene===8?.55:.24}
  });
  const {bridge}=app;
  const device=gpu?bridge.device:canvas.getContext("webgl2");
  const valid=()=> (app.backend || "webgl2")===backend && !bridge.isLost?.() &&
    (!gpu || bridge.device===device);
  let disposed=false;
  function dispose(){
    if(disposed)return;
    disposed=true;
    app.dispose();
    if(!gpu)device?.getExtension("WEBGL_lose_context")?.loseContext();
  }
  // A WebGPU request may silently become WebGL. Never time the wrong API.
  if(!device || !valid()){
    dispose();
    throw Error(backend+" unavailable");
  }
  addEventListener("pagehide",dispose,{once:true});
  if(gpu){
    device.lost.then(()=>{if(!disposed)error("lost");});
    device.addEventListener("uncapturederror",e=>error(e.error.message));
  }
  const effects=await sample();
  const params=new URLSearchParams(location.search);
  const animate=scene===8?orbit(app):world(app,scene,params.has("visitor"));
  let start;
  async function tick(ms){
    if(disposed)return;
    if(!due(ms))return requestAnimationFrame(tick);
    start??=ms;
    const t=(ms-start)*.001;
    animate(t,Number(window.frameElement?.dataset.power??effects.power));
    effects.draw(ms);
    app.frame(t);
    if(!valid()){error("lost");return;}
    if(await frame(device,bridge.adapter?.isFallback===true))requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
}
run().catch(e=>{console.error(e);error(e.message);});
