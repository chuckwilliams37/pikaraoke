// Orbit has five render paths. The eight original worlds and Lucky Points have three.
// Each iframe owns its rendering device, so a failed pipeline can be discarded.
window.createClubGraphics = function ({root, socket, base, idle, preview, resume, detach}) {
  const motion=matchMedia("(prefers-reduced-motion: reduce)");
  const engines={
    gl:{page:"three",title:"Three.js · WebGL2"},
    gpu:{page:"three",title:"Three.js · WebGPU",gpu:true,next:"gl"},
    blood:{page:"blood",title:"ThreeBlood · WebGPU",gpu:true,next:"gl"},
    cherry_gl:{page:"cherry",title:"cherry3d · WebGL2",next:"gl"},
    cherry_gpu:{page:"cherry",title:"cherry3d · WebGPU",gpu:true,next:"cherry_gl"}
  };
  const modes={auto:"blood",three:"gl",blood:"blood",gpu:"gpu",cherry_gl:"cherry_gl",cherry_gpu:"cherry_gpu"};
  // Rotate the starting position so each backend runs early, middle and late.
  const orbitOrder=["gl","blood","cherry_gpu","cherry_gl","gpu",
    "cherry_gpu","cherry_gl","gpu","gl","blood",
    "gpu","gl","blood","cherry_gpu","cherry_gl"];
  const stageOrder=["gl","cherry_gpu","cherry_gl","cherry_gpu","cherry_gl","gl","cherry_gl","gl","cherry_gpu"];
  const blocked=new Set();
  let picks={};
  const names=window.clubSceneNames;
  let scene=null, owner=root, original, visitor=false, scoring=false, scorePower=0;
  const layer=document.createElement("div");
  layer.className="orbit-layer";
  layer.setAttribute("aria-hidden","true");
  const caption=document.createElement("div");
  caption.className="orbit-test-label";
  let preference="auto", active="idle", reason="none", last="";
  let child, watchdog, run, pending, previewTimer, lastPreview=0;
  const gpuPossible=()=>!!(window.isSecureContext && navigator.gpu?.requestAdapter);
  const eligible=()=>!scoring && !motion.matches && !document.hidden && idle();
  const report=data=>{
    if(socket.connected) socket.emit("graphics_report",data);
  };
  function state(engine=active) {
    active=engine;
    const status={engine,scene:run?.scene??scene,reason,visible:!document.hidden,idle:eligible() && !run};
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
    owner.classList.remove("orbit-live","orbit-test","sample-show");
    if(owner!==root)owner.classList.remove("cherry-score");
    owner=root;
    scene=null;
    original=null;
    visitor=false;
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
    const id=run?.scene??scene;
    frame.title=names[id];
    frame.allow="camera 'none'; microphone 'none'; display-capture 'none'";
    frame.setAttribute("inert","");
    const page=engine==="gl"&&id!==8?"stage":engines[engine].page;
    frame.dataset.season=document.documentElement.dataset.clubSeason || "";
    if(owner!==root)frame.dataset.power=scorePower;
    frame.src=base+"/static/renderers/"+page+"/index.html?api="+engine+
      (id===8?"":"&scene="+id)+(run?"":"&live=1")+(owner!==root?"&actual=1":"")+
      (visitor?"&visitor=1":"");
    const handleError=kind=>{if(child===frame) fail(kind);};
    frame.onerror=()=>handleError("failed");
    const arm=ms=>{
      clearTimeout(watchdog);
      watchdog=setTimeout(()=>handleError("timeout"),ms);
    };
    pending=data=>{
      if(data.error) handleError(["lost","unavailable","failed","blank"].includes(data.error)?data.error:"failed");
      else receive(data,arm);
    };
    fit();
    if(!layer.isConnected) owner.prepend(layer);
    layer.append(frame);
    arm(run?55000:5500);
  }
  window.addEventListener("message",e=>{
    if(child && e.source===child.contentWindow && e.origin===location.origin && e.data?.clubOrbit===true)
      pending(e.data);
  });
  function live(engine,height){
    if(engine==="gl" && original){
      // Mount the original Three.js scene in place, preserving score overlays.
      const restore=original, id=scene;
      release();
      scene=id;
      restore();
      return;
    }
    if(!engine){release();resume();return;}
    const {gpu,next}=engines[engine];
    const key=scene+":"+engine;
    if(blocked.has(key))return live(next,height);
    if(gpu && !gpuPossible()){
      reason="unavailable";
      return live(next,height);
    }
    function fail(kind){
      blocked.add(key);
      reason=(!next && kind!=="slow") ? "webgl" : kind;
      live(next,height);
    }
    state("starting");
    mount(engine,height,fail,(data,arm)=>{
      if (!data.ready) return;
      if(data.slow){
        if (height>360) live(engine,360);
        else fail("slow");
        return;
      }
      state(engine);
      arm(3700);
    });
  }
  function orbit(){
    if(!eligible() || run) return false;
    detach();
    scene=8;
    root.classList.add("orbit-live");
    reason="none";
    live(preference==="auto" && picks[8] || modes[preference],innerHeight<=480?360:720);
    return true;
  }
  function world(id,restore,options={}){
    if(motion.matches || document.hidden || run)return false;
    scene=id;
    reason="none";
    const chosen=preference==="auto"?(picks[id]||"cherry_gl"):preference;
    const engine=chosen.startsWith("cherry_")?chosen:"gl";
    if(engine==="gl" && restore)return false;
    detach();
    owner=options.panel||root;
    original=restore;
    visitor=!!options.visitor;
    owner.classList.add("orbit-live");
    if(id===9) owner.classList.add(owner===root?"sample-show":"cherry-score");
    live(engine,innerHeight<=480?360:720);
    return true;
  }
  function summarize(rows){
    const results={},software=[];
    for(const [name,passes] of Object.entries(rows)){
      if(passes.length!==3)continue;
      results[name]={};
      for(const key of ["fps","p95","first"])
        results[name][key]=passes.map(row=>row[key]).sort((a,b)=>a-b)[1];
      if(passes.some(row=>row.fallback===true))software.push(name);
    }
    return {results,fallback:!!software.length,...(software.length?{software}:{})};
  }
  function beginScene(id){
    Object.assign(run,{scene:id,order:id===8?orbitOrder:stageOrder,index:0,rows:{},
      skip:new Set(gpuPossible()?[]:Object.keys(engines).filter(key=>engines[key].gpu))});
    state("testing");
    step();
  }
  function finish(status,restore=true) {
    if(!run)return;
    const {id,rows,index,offset,batch}=run;
    const payload={id,status,steps:offset+index};
    // Commit all ten together. Nothing is stored if the host stops or a song starts.
    if(status==="complete"){
      const entry=summarize(rows);
      if(batch){
        batch.push(entry);
        if(batch.length<names.length){
          run.offset+=index;
          beginScene(batch.length);
          return;
        }
        payload.batch=batch;
      }else if(Object.keys(entry.results).length)Object.assign(payload,entry);
      else payload.status="unsupported";
    }
    run=null;
    release();
    report(payload);
    if(restore) resume();
    else state("idle");
  }
  function step(){
    if(!eligible()){finish("interrupted");return;}
    const {id,height,rows,skip,order}=run;
    while(run.index<order.length && skip.has(order[run.index]))run.index++;
    if(run.index===order.length){finish("complete");return;}
    const name=order[run.index];
    const {title}=engines[name];
    const pass=(rows[name]?.length||0)+1;
    const position=run.batch?(run.scene+1)+" / "+names.length+"  ·  ":"";
    caption.textContent=position+names[run.scene]+"  ·  "+title+"  ·  "+height+"p  ·  "+pass+" / 3";
    report({id,status:"running",steps:run.offset+run.index});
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
    if(!eligible()||owner!==root){report({id:data.id,status:"interrupted"});return;}
    release();
    detach();
    const id=data.scene??8;
    if(!Number.isInteger(id)||!names[id]){report({id:data.id,status:"unsupported"});resume();return;}
    run={id:data.id,height:data.height,offset:0,batch:data.all?[]:null};
    root.classList.add("orbit-test");
    root.append(caption);
    beginScene(data.all?0:id);
  });
  socket.on("graphics_stop",id=>{if(id===run?.id)finish("stopped");});
  socket.on("disconnect",()=>{last="";finish("offline");});
  socket.on("connect",()=>{last="";setTimeout(()=>state(),100);});
  // Registration can arrive just after the first frame.
  socket.on("network_update",()=>{last="";state();});
  // A closed polling tab can outlive its page on the server. Refresh the
  // visible TV only, even if the same world is still being displayed.
  setInterval(()=>{
    if(!document.hidden && socket.connected){last="";state();}
  },4000);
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
    orbit,world,
    season(value){if(child)child.dataset.season=value;},
    score:{
      show(panel,power){
        scoring=true;
        scorePower=power;
        if(owner===panel && child){
          child.dataset.power=power;
          return true;
        }
        if(run)finish("interrupted",false);
        release();
        const restore=()=>{
          const rendered=window.concert?.(panel,-1,scorePower);
          state(rendered?"stage":"flat");
        };
        if(!world(9,restore,{panel})){
          if(motion.matches || document.hidden)return false;
          restore();
        }
        return true;
      },
      stop(){
        if(!scoring)return;
        scoring=false;
        if(scene===9){
          release();
          state("idle");
        }
      }
    },
    configure(data,completed=false){
      const before=preference==="auto"?picks[scene]:preference;
      if(data?.autoRenderers){
        const next={};
        for(const id of names.keys()){
          const backend=data.autoRenderers[id];
          if(Object.hasOwn(engines,backend) && (id===8 || stageOrder.includes(backend)))next[id]=backend;
        }
        if(JSON.stringify(next)!==JSON.stringify(picks))blocked.clear();
        picks=next;
      }
      this.select(data?.renderer);
      // A completed run may change the world that just resumed. Apply it now
      // without disturbing a song, a preview or a new test.
      if(completed && preference==="auto" && !run && scene!==null && scene<8 &&
          eligible() && picks[scene] && before!==picks[scene])resume();
    },
    select(value,explicit=false,choice=8){
      if(!Object.hasOwn(modes,value))return;
      if(value===preference && !explicit)return;
      preference=value;
      blocked.clear();
      reason="none";
      clearTimeout(previewTimer);
      if(explicit && eligible() && !run) {
        // Collapse rapid taps across multiple remotes. Always honor the last one.
        previewTimer=setTimeout(()=>{
          if(!eligible() || run)return;
          lastPreview=Date.now();
          preview(choice);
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
