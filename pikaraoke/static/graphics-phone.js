// Lives in the persistent remote. Only poll the small TV snapshot while it is open.
window.createGraphicsPhone = function(sheet, panel) {
  const get=selector=>panel.querySelector(selector);
  const details=get("details"), notice=get("[data-gfx-notice]"), resolution=get("[data-resolution]");
  const scenes=get("[data-scene]"), preview=get("[data-preview]"), names=window.clubSceneNames;
  for(const [id,name] of names.entries())scenes.add(new Option(name,String(id)));
  scenes.value="8";
  const start=get("[data-test=start]"),stop=get("[data-test=stop]"),bar=get("progress");
  const all=get("[data-test=all]"), picks=get("[data-picks]"), list=get("[data-pick-list]");
  let picksKey="", initialized=false;
  const engines={stage:"Three.js · WebGL2",gl:"Three.js · WebGL2",blood:"ThreeBlood · WebGPU",
    cherry_gl:"cherry3d · WebGL2",cherry_gpu:"cherry3d · WebGPU",
    gpu:"Three.js · WebGPU",starting:"Starting…",idle:"Standby",testing:"Testing",flat:"2D fallback",reduced:"Reduced motion"};
  const reasons={blank:"The previous renderer produced a blank frame.",unavailable:"WebGPU unavailable.",lost:"GPU device lost.",failed:"Renderer failed to start.",
    slow:"The TV switched to lighter graphics after slow frames.",timeout:"The renderer stopped responding.",webgl:"This scene needs WebGL2 or WebGPU."};
  const modes={auto:"Auto learns from this TV’s benchmarks.",
    cherry_gl:"All scenes try cherry3d WebGL2, then Three.js GL.",
    cherry_gpu:"All scenes try cherry3d WebGPU, then cherry3d GL and Three.js GL.",
    three:"All scenes use Three.js with WebGL2.",
    gpu:"Orbit tries Three.js with WebGPU. Other scenes use Three.js GL.",
    blood:"ThreeBlood plays Orbit more often. Other scenes use Three.js GL."};
  const endings={complete:"Complete",stopped:"Stopped",offline:"TV disconnected",
    timeout:"TV did not respond",interrupted:"Interrupted by the stage",unsupported:"No compatible renderer"};
  let allowed=false, host=false, timer, sequence=0, latest, sending=false;
  const labels={gl:"Three.js GL",gpu:"Three.js GPU",blood:"ThreeBlood",cherry_gl:"cherry3d GL",cherry_gpu:"cherry3d GPU"};
  function showPicks(data,active){
    const saved=Object.entries(data.sources||{});
    picks.hidden=active || !saved.length;
    if(picks.hidden)return;
    const key=JSON.stringify([saved,data.autoRenderers]);
    if(key===picksKey)return;
    picksKey=key;
    get("[data-picks] summary").textContent="Auto picks · "+saved.length+" of "+names.length;
    list.replaceChildren();
    for(const [id,source] of saved){
      const button=document.createElement("button"), span=document.createElement("span");
      button.type="button";
      button.dataset.view=source;
      span.textContent=labels[data.autoRenderers[id]]+" · "+source.split(":")[1]+"p";
      button.append(names[id],span);
      list.append(button);
    }
  }
  function results(test,pick) {
    get("[data-fallback]").hidden=!test.fallback;
    const rows=get("tbody");
    rows.replaceChildren();
    for(const [id,label] of Object.entries(labels)){
      if(scenes.value!=="8" && (id==="blood" || id==="gpu"))continue;
      const r=test.results[id];
      const tr=rows.insertRow();
      if(id===pick)tr.className="auto-pick";
      for(const value of [id===pick?"★ "+label:label,r?r.fps.toFixed(1):"—",r?Math.round(r.p95)+"ms":"—",r?(r.first<1000?Math.round(r.first)+"ms":(r.first/1000).toFixed(1)+"s"):"—"])
        tr.insertCell().textContent=value;
    }
  }
  function draw(data){
    if(!allowed || !data)return;
    latest=data;
    panel.hidden=false;
    const test=data.test, running=test?.status==="running";
    if(!initialized && host && data.height){
      resolution.value=String(data.height);
      initialized=true;
    }
    if(running){
      if(!test.all)scenes.value=String(test.scene);
      resolution.value=String(test.height);
    }
    const scene=Number(scenes.value);
    const orbit=scene===8;
    const hint=data.screens===0?"Open the TV on the host computer.":
      data.screens>1?"Keep one local TV visible.":data.engine==="reduced"?"TV reduced motion is on.":reasons[data.reason]||"";
    get("[data-engine]").textContent=engines[data.engine] || "No single TV";
    get("[data-now]").textContent=names[data.scene]?"On TV · "+names[data.scene]:"";
    const pick=data.autoRenderers?.[scene];
    const auto=pick?"Auto pick · "+engines[pick]:"Default · "+engines[orbit?"blood":"cherry_gl"];
    get("[data-mode-note]").textContent=(data.mode==="auto"?auto+".":modes[data.mode])+(scene===9?" Preview uses a silent sample.":"");
    preview.disabled=sending || !!data.testing || data.screens!==1 || !data.idle;
    scenes.disabled=sending || !!data.testing;
    notice.textContent=data.testing ? (host?"":"The host is testing the TV.") : hint;
    for(const button of panel.querySelectorAll("[data-mode]")){
      button.hidden=!orbit && ["blood","gpu"].includes(button.dataset.mode);
      const selected=!orbit && ["blood","gpu"].includes(data.mode)?"three":data.mode;
      button.setAttribute("aria-pressed",String(button.dataset.mode===selected));
      button.disabled=sending || !!data.testing;
    }
    details.hidden=!host;
    if(!host){clearPrivate();return;}
    const active=running===true;
    stop.hidden=bar.hidden=!active;
    start.hidden=all.hidden=get("[data-all-note]").hidden=active;
    get("[data-unsaved]").hidden=!data.unsaved;
    showPicks(data,active);
    stop.disabled=sending;
    start.disabled=all.disabled=sending||!data.available;
    resolution.disabled=sending||active;
    if(active){bar.max=test.total;bar.value=test.steps;resolution.value=String(test.height);}
    const help=data.available || data.screens!==1 || data.engine==="reduced" ? "" :
      "Wait for an idle TV. Use Party Break for a queued song and pause videos.";
    const key=scene+":"+resolution.value, saved=data.history?.[key];
    const matching=!test?.all && test?.scene===scene && test.height===Number(resolution.value);
    const label=names[scene]+" · "+resolution.value+"p";
    const outcome=matching && !active && test.status!=="complete"?endings[test.status]:"";
    let batch="";
    if(test?.all){
      if(active)batch="Scene "+(test.scene+1)+" of "+names.length+" · "+names[test.scene];
      else if(test.status==="complete")batch="Updated "+test.count+" of "+names.length+" Auto picks · "+test.height+"p"+
        (test.count<names.length?". Other scenes keep their previous settings.":"");
      else batch=endings[test.status]+". Previous picks kept.";
    }else if(matching && test.status==="complete" && !test.count)batch="No eligible renderer. Previous Auto pick kept.";
    get("[data-batch-status]").textContent=batch;
    get("[data-test-status]").textContent=active?
      (test.all?test.height+"p":label)+" · "+test.steps+" of "+test.total+" passes checked":
      [outcome,saved?"Last complete · "+label:label,help].filter(Boolean).join(" · ");
    get("[data-test-results]").hidden=active || !saved;
    if(!active && saved)results(saved,data.sources?.[scene]===key?pick:null);
  }
  function clearPrivate(){
    initialized=false;
    picksKey="";
    list.replaceChildren();
    get("tbody").replaceChildren();
    get("[data-batch-status]").textContent="";
    get("[data-test-status]").textContent="";
    details.open=picks.open=false;
  }
  panel.addEventListener("change",()=>draw(latest));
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
    if(button.dataset.view){
      if(!host || latest?.testing)return;
      [scenes.value,resolution.value]=button.dataset.view.split(":");
      draw(latest);
      get("[data-test-status]").scrollIntoView({block:"start"});
      return;
    }
    sending=true;
    const current=++sequence;
    draw(latest);
    if(button===start || button===all)get("[data-test-status]").textContent="Asking the TV…";
    try{
      let data;
      if(button.dataset.mode || button===preview){
        const mode=button.dataset.mode||latest.mode;
        await window.clubPartyCall("phone","remote",{command:"renderer:"+mode+":"+scenes.value});
        data={...latest,mode};
      } else if(host){
        data=await window.clubPartyCall("host","graphics_"+button.dataset.test,{height:Number(resolution.value),scene:Number(scenes.value)});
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
        clearPrivate();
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
