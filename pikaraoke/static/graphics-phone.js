// Lives in the persistent remote. Only poll the small TV snapshot while it is open.
window.createGraphicsPhone = function(sheet, panel) {
  const get=selector=>panel.querySelector(selector);
  const details=get("details"), notice=get("[data-gfx-notice]"), resolution=get("select");
  const start=get("[data-test=start]"),stop=get("[data-test=stop]"),bar=get("progress");
  const engines={stage:"Stage · WebGL2",gl:"Three.js · WebGL2",blood:"ThreeBlood · WebGPU",
    cherry_gl:"cherry3d · WebGL2",cherry_gpu:"cherry3d · WebGPU",
    gpu:"Three.js · WebGPU",starting:"Starting Orbit…",idle:"Standby",testing:"Testing",flat:"2D fallback",reduced:"Reduced motion"};
  const reasons={unavailable:"WebGPU unavailable.",lost:"GPU device lost.",failed:"Renderer failed to start.",
    slow:"Orbit switched to lighter graphics after slow frames.",timeout:"The renderer stopped responding.",webgl:"Orbit needs WebGL2 or WebGPU."};
  const modes={auto:"Auto tries ThreeBlood, then Three.js if needed.",
    cherry_gl:"Orbit tries cherry3d WebGL2, then Three.js GL.",
    cherry_gpu:"Orbit tries cherry3d WebGPU, then cherry3d GL and Three.js GL.",
    three:"Orbit uses Three.js with WebGL2.",
    gpu:"Orbit tries Three.js with WebGPU, then WebGL2.",
    blood:"Orbit appears more often. Three.js takes over if WebGPU fails."};
  const endings={complete:"Complete",stopped:"Stopped",offline:"TV disconnected",
    timeout:"TV did not respond",interrupted:"Interrupted by the stage",unsupported:"No compatible renderer"};
  let allowed=false, host=false, timer, sequence=0, latest, sending=false;
  function results(test) {
    get("[data-fallback]").hidden=!test.fallback;
    const rows=get("tbody");
    rows.replaceChildren();
    for(const [id,label] of [["gl","Three.js GL"],["gpu","Three.js GPU"],["blood","ThreeBlood"],
      ["cherry_gl","cherry3d GL"],["cherry_gpu","cherry3d GPU"]]){
      const r=test.results[id];
      const tr=rows.insertRow();
      for(const value of [label,r?r.fps.toFixed(1):"—",r?Math.round(r.p95)+"ms":"—",r?(r.first<1000?Math.round(r.first)+"ms":(r.first/1000).toFixed(1)+"s"):"—"])
        tr.insertCell().textContent=value;
    }
  }
  function draw(data){
    if(!allowed || !data)return;
    latest=data;
    panel.hidden=false;
    const test=data.test, running=test?.status==="running";
    const hint=data.screens===0?"Open the TV on the host computer.":
      data.screens>1?"Keep one local TV visible.":data.engine==="reduced"?"TV reduced motion is on.":reasons[data.reason]||"";
    get("[data-engine]").textContent=engines[data.engine] || "No single TV";
    get("[data-mode-note]").textContent=modes[data.mode]+" Tap a mode to preview when idle. Other worlds stay on Three.js.";
    notice.textContent=data.testing ? (host?"":"The host is testing the TV.") : hint;
    for(const button of panel.querySelectorAll("[data-mode]")){
      button.setAttribute("aria-pressed",String(button.dataset.mode===data.mode));
      button.disabled=sending || !!data.testing;
    }
    details.hidden=!host;
    if(!host){get("tbody").replaceChildren();return;}
    const active=running===true;
    stop.hidden=bar.hidden=!active;
    start.hidden=active;
    stop.disabled=sending;
    start.disabled=sending||!data.available;
    resolution.disabled=sending||active;
    if(active){bar.max=test.total;bar.value=test.steps;resolution.value=String(test.height);}
    const help=data.available || data.screens!==1 || data.engine==="reduced" ? "" :
      "Wait for an idle TV. Use Party Break for a queued song and pause videos.";
    get("[data-test-status]").textContent=active?"Testing at "+test.height+"p · "+test.steps+" of "+test.total+" passes checked":
      [test?endings[test.status]+" · "+test.height+"p":"",help].filter(Boolean).join(" · ");
    get("[data-test-results]").hidden=test?.status!=="complete";
    if(test?.status==="complete")results(test);
  }
  function schedule(delay=2100){
    clearTimeout(timer);
    if(sheet.open && allowed && !document.hidden)timer=setTimeout(refresh,delay);
  }
  async function refresh(){
    if(!allowed || !sheet.open || sending)return;
    const current=++sequence;
    try{
      const data=await window.clubPartyCall("phone","graphics");
      if(current===sequence)draw(data);
    }catch{
      if(current===sequence)notice.textContent="Waiting for the TV connection…";
    }finally{if(current===sequence)schedule();}
  }
  panel.addEventListener("click",async event=>{
    const button=event.target.closest("button");
    if(!button || button.disabled || !allowed || sending)return;
    event.stopPropagation();
    sending=true;
    const current=++sequence;
    draw(latest);
    if(button.dataset.test==="start")get("[data-test-status]").textContent="Asking the TV…";
    try{
      let data;
      if(button.dataset.mode){
        await window.clubPartyCall("phone","remote",{command:"renderer:"+button.dataset.mode});
        data={...latest,mode:button.dataset.mode};
      } else if(host){
        data=await window.clubPartyCall("host","graphics_"+button.dataset.test,{height:Number(resolution.value)});
      }
      if(current===sequence)latest=data;
    }catch(err){
      if(current===sequence) {
        sending=false;
        draw(latest);
        notice.textContent=err.message;
        schedule(5000);
        return;
      }
    }finally{
      if(current===sequence && sending){sending=false;draw(latest);schedule(350);}
    }
  });
  document.addEventListener("visibilitychange",()=>schedule(50));
  return {
    status(data){
      allowed=!!data?.remote;
      host=!!data?.host;
      if(!allowed){
        sequence++;
        sending=false;
        panel.hidden=true;
        latest=null;
        get("tbody").replaceChildren();
        clearTimeout(timer);
        return;
      }
      if(!sending && data.graphics)draw(data.graphics);
      if(sheet.open)schedule();
    },
    open(){schedule(30);},
    close(){clearTimeout(timer);}
  };
};
