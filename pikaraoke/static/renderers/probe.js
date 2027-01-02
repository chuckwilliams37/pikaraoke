// Each pass lives in a disposable same-origin iframe. Only aggregate timings leave it.
const live = new URLSearchParams(location.search).has("live");
let last=0, first=0, count=0, stopped=false, slow=0, beat=0, previous=0;
const intervals=[];
function send(data) {
  if (parent!==window) parent.postMessage({clubOrbit:true,...data},location.origin);
}
export function error(message) {
  if (stopped) return;
  stopped=true;
  const reason=/lost|destroyed/i.test(message) ? "lost" :
    /unavailable|adapter/i.test(message) ? "unavailable" : "failed";
  send({error:message==="blank"?"blank":reason});
}
addEventListener("error",e=>error(e.message));
addEventListener("unhandledrejection",e=>error(String(e.reason)));
document.querySelector("canvas").addEventListener("webglcontextlost",()=>error("lost"));

export function due(time) {
  if (!live || time-previous>=32) { previous=time; return true; }
  return false;
}

// WebGL fences allow playback, the remote and layout to continue during GPU work.
async function complete(device) {
  if (device.queue) return device.queue.onSubmittedWorkDone();
  const gl=device;
  const sync=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);
  if (!sync) throw Error("lost");
  gl.flush();
  try {
    while (true) {
      const status=gl.clientWaitSync(sync,0,0);
      if(status===gl.WAIT_FAILED || gl.isContextLost()) throw Error("lost");
      if(status!==gl.TIMEOUT_EXPIRED) break;
      await new Promise(resolve=>setTimeout(resolve,1));
    }
  } finally { gl.deleteSync(sync); }
}

// A driver can submit GPU work successfully yet present a black frame.
// Check the local scene canvas during warmup only. No pixels leave the frame.
let picture=false;
function hasPicture(){
  const sample=document.createElement("canvas");
  sample.width=16;sample.height=9;
  const ctx=sample.getContext("2d",{willReadFrequently:true});
  if(!ctx)return false;
  ctx.drawImage(document.querySelector("canvas"),0,0,16,9);
  const rgba=ctx.getImageData(0,0,16,9).data;
  for(let i=4;i<rgba.length;i+=4){
    if(Math.abs(rgba[i]-rgba[0])+Math.abs(rgba[i+1]-rgba[1])+Math.abs(rgba[i+2]-rgba[2])>12)return true;
  }
  return false;
}

export async function frame(device,fallback=false) {
  if (stopped) return false;
  if(count===2 || (count===4 && !picture)){
    picture=hasPicture();
    if(!picture && count===4){error("blank");return false;}
  }
  if (!live || !count) await complete(device);
  if (stopped) return false;
  const end=performance.now();
  if (!count) first=end;
  if (live) {
    if (count>4) slow=end-last>85 ? slow+1 : Math.max(0,slow-1);
    if (!count || end-beat>=1000 || slow>=6) {
      send({ready:true,slow:slow>=6});
      beat=end;
    }
  } else if (count>=6) intervals.push(end-last);
  last=end;
  count++;
  if (live || intervals.length<36) return true;
  const canvas=document.querySelector("canvas");
  send({done:true, fallback, height:canvas.height,width:canvas.width,
    fps:Math.round(360000/intervals.reduce((a,b)=>a+b,0))/10,
    p95:Math.round(intervals.sort((a,b)=>a-b)[34]*10)/10,
    first:Math.round(first)});
  return false;
}
