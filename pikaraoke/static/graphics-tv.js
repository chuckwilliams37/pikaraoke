// Orbit is the ported scene. Classic worlds and Lucky Points retain the Club stage.
// Each iframe owns its rendering device, so a failed pipeline can be discarded.
window.createClubGraphics = function ({root, socket, base, idle, preview, resume, detach}) {
  const motion=matchMedia("(prefers-reduced-motion: reduce)");
  const order=["gl","blood","gpu","gpu","gl","blood","blood","gpu","gl"];
  const layer=document.createElement("div");
  layer.className="orbit-layer";
  layer.setAttribute("aria-hidden","true");
  const caption=document.createElement("div");
  caption.className="orbit-test-label";
  let preference="auto", active="idle", reason="none", last="", blocked=false, glBlocked=false;
  let child, watchdog, run, pending, previewTimer, lastPreview=0;
  const gpuPossible=()=>!!(window.isSecureContext && navigator.gpu?.requestAdapter);
  const eligible=()=>!motion.matches && !document.hidden && idle();
  const report=data=>{
    if(socket.connected) socket.emit("graphics_report",data);
  };
  function state(engine=active) {
    active=engine;
    const status={engine,reason,visible:!document.hidden,idle:eligible() && !run};
    const key=JSON.stringify(status);
    if (last!==key && socket.connected) {last=key;report(status);}
  }
  function clearFrame(){
    clearTimeout(watchdog);
    child?.remove();
    child=null;
    pending=null;
  }
  function release(){
    clearFrame();
    layer.remove();
    caption.remove();
    root.classList.remove("orbit-live","orbit-test");
  }
  function fit(){
    if(!child) return;
    const w=Number(child.width),h=Number(child.height);
    const scale=(run?Math.min:Math.max)(innerWidth/w,innerHeight/h);
    child.style.transform="translate(-50%,-50%) scale("+scale+")";
  }
  function mount(engine,height,fail,receive) {
    clearFrame();
    const frame=child=document.createElement("iframe");
    frame.width=Math.round(height*16/9);
    frame.height=height;
    frame.tabIndex=-1;
    frame.title="Club Orbit";
    frame.allow="camera 'none'; microphone 'none'; display-capture 'none'";
    frame.setAttribute("inert","");
    const page=engine==="blood"?"blood":"three";
    frame.src=base+"/static/renderers/"+page+"/index.html?api="+engine+(run?"":"&live=1");
    const handleError=kind=>{if(child===frame) fail(kind);};
    frame.onerror=()=>handleError("failed");
    const arm=ms=>{
      clearTimeout(watchdog);
      watchdog=setTimeout(()=>handleError("timeout"),ms);
    };
    pending=data=>{
      if(data.error) handleError(["lost","unavailable","failed"].includes(data.error)?data.error:"failed");
      else receive(data,arm);
    };
    fit();
    if(!layer.isConnected) root.prepend(layer);
    layer.append(frame);
    arm(run?55000:5500);
  }
  window.addEventListener("message",e=>{
    if(child && e.source===child.contentWindow && e.origin===location.origin && e.data?.clubOrbit===true)
      pending(e.data);
  });
  function live(engine,height){
    if(engine==="gl" && glBlocked){release();resume();return;}
    state("starting");
    mount(engine,height,kind=>{
      if(engine!=="gl"){
        blocked=true;
        reason=kind;
        live("gl",height);
      }else{
        glBlocked=true;
        reason="webgl";
        release();
        resume();
      }
    },(data,arm)=>{
      if (!data.ready) return;
      if(data.slow){
        if (height>360) {live(engine,360);return;}
        if(engine!=="gl"){
          blocked=true;
          reason="slow";
          live("gl",720);
        } else {
          glBlocked=true;
          reason="slow";
          release();
          resume();
        }
        return;
      }
      state(engine);
      arm(3700);
    });
  }
  function orbit(){
    if(!eligible() || run) return false;
    detach();
    root.classList.add("orbit-live");
    if(preference!=="three" && !gpuPossible()) {
      reason="unavailable";
      blocked=true;
    }
    const backend=preference==="three" || blocked ? "gl" : preference==="gpu" ? "gpu" : "blood";
    live(backend,innerHeight<=480?360:720);
    return true;
  }
  function finish(status,restore=true) {
    if(!run)return;
    const {id,rows}=run;
    const results={};
    for(const [name,passes] of Object.entries(rows)){
      if(passes.length!==3)continue;
      results[name]={};
      for(const key of ["fps","p95","first"])
        results[name][key]=passes.map(row=>row[key]).sort((a,b)=>a-b)[1];
    }
    if(status==="complete"&&!Object.keys(results).length)status="unsupported";
    run=null;
    release();
    const fallback=Object.values(rows).some(passes=>passes.some(row=>row.fallback===true));
    report({id,status,steps:9,results,fallback});
    if(restore) resume();
    else state("idle");
  }
  function step(){
    if(!eligible()){finish("interrupted");return;}
    const {id,height,rows,skip}=run;
    while(run.index<order.length && skip.has(order[run.index]))run.index++;
    if(run.index===order.length){finish("complete");return;}
    const name=order[run.index];
    const title={gl:"Three.js · WebGL2",gpu:"Three.js · WebGPU",blood:"ThreeBlood · WebGPU"}[name];
    const pass=(rows[name]?.length||0)+1;
    caption.textContent="Graphics test  ·  "+title+"  ·  "+height+"p  ·  "+pass+" / 3";
    report({id,status:"running",steps:run.index});
    const next=row=>{
      if(!run || run.id!==id)return;
      if(row) (rows[name]??=[]).push(row);
      else skip.add(name);
      run.index++;
      step();
    };
    mount(name,height,()=>next(null),data=>{
      if(!data.done)return;
      next(data.height===height && data.width===Math.round(height*16/9)?data:null);
    });
  }
  socket.on("graphics_start",data=>{
    if(run || typeof data?.id!=="string" || ![360,720,1080].includes(data.height))return;
    if(!eligible()){report({id:data.id,status:"interrupted"});return;}
    release();
    detach();
    run={...data,index:0,rows:{},skip:new Set(gpuPossible()?[]:["blood","gpu"])};
    root.classList.add("orbit-test");
    root.append(caption);
    state("testing");
    step();
  });
  socket.on("graphics_stop",id=>{if(id===run?.id)finish("stopped");});
  socket.on("disconnect",()=>{last="";finish("offline");});
  socket.on("connect",()=>{last="";setTimeout(()=>state(),100);});
  // Registration can arrive just after the first frame.
  socket.on("network_update",()=>{last="";state();});
  addEventListener("resize",fit);
  function visibility(){
    if(run && !eligible())finish("interrupted",false);
    if(document.hidden || motion.matches){
      if(child)release();
      detach();
      state(motion.matches?"reduced":"idle");
    } else if(!root.hidden)resume();
    state();
  }
  if(motion.addEventListener)motion.addEventListener("change",visibility);
  else motion.addListener(visibility);
  document.addEventListener("visibilitychange",visibility);
  return {
    get mode(){return preference;},
    get testing(){return !!run;},
    state,
    orbit,
    select(value,explicit=false){
      if(!["auto","three","blood","gpu"].includes(value))return;
      if(value===preference && !explicit)return;
      preference=value;
      blocked=glBlocked=false;
      reason="none";
      clearTimeout(previewTimer);
      if(explicit && eligible() && !run) {
        // Collapse rapid taps across multiple remotes. Always honor the last one.
        previewTimer=setTimeout(()=>{
          if(!eligible() || run)return;
          lastPreview=Date.now();
          preview();
        },Math.max(0,800-(Date.now()-lastPreview)));
      }else state();
    },
    leave(){
      clearTimeout(previewTimer);
      if(run)finish("interrupted",false);
      release();
    }
  };
};
