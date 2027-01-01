// Page-scoped and intentionally ephemeral. No storage, remembered opt-in or
// replayed commands when a shared phone changes singer or comes back online.
window.initGeekPhone=(call,refresh)=>{
  const panel=document.getElementById("geek-mode");
  const guide=document.getElementById("phone-guide");
  let actor=getUserCookie()||"";
  const bus=window.socket;
  const q=sel=>panel.querySelector(sel);
  const choices=q("fieldset"), share=q("input"), start=q("[data-geek-start]");
  const language=q("select"), stop=q("[data-geek-stop]"), note=q("[role=status]");
  const report=q("[data-geek-report]"), clear=q("[data-geek-clear]");
  const reveal=q("[data-geek-reveal]");
  const events=new AbortController();
  let access={}, play, run, result, busy=false, beat, expiration, generation=0;
  let message="", phase="", wake;
  async function stayAwake(id) {
    if(!navigator.wakeLock?.request) return;
    try {
      const lock=await navigator.wakeLock.request("screen");
      if(run===id) wake=lock;
      else await lock.release();
    } catch { /* Keep the manual screen-awake hint for plain Wi-Fi and low battery. */ }
  }
  function say(en,es) { return language.value==="es"?es:en; }
  function render(){
    const mine=play && access.mine===play && actor===getUserCookie();
    const ready=mine && access.ready && !lastNp?.is_paused;
    panel.hidden=!(mine || result || run || message);
    panel.lang=language.value;
    q("summary span").textContent=actor;
    q("summary b").textContent=result?say("Results","Resultados"):run?
      (phase==="live"?say("Live","Activo"):say("On","Sí")):say("Off","No");
    choices.hidden=!mine || !!run || !!result;
    choices.disabled=!!busy;
    language.disabled=!!run || !!busy || !!result;
    share.disabled=!ready;
    start.disabled=!ready || busy || access.busy;
    stop.hidden=!run;
    clear.hidden=!result && !message;
    language.hidden=!!run || !!result;
    reveal.hidden=!result || !!report.childElementCount;
    reveal.textContent=say("Reveal for ","Mostrar a ")+actor;
    report.hidden=!report.childElementCount;
    q("[data-geek-copy]").textContent=say(
      "For this solo only. AUX doesn’t return vocals. The TV browser’s mic may hear the whole room, so ask everyone nearby first. No audio saved or sent. Keep Home open and awake.",
      "Solo para esta canción. AUX no devuelve las voces. El micrófono del equipo puede captar toda la sala. Pide permiso primero. No se guarda ni se envía audio. Mantén la pantalla abierta y activa.");
    q("label span").textContent=say("Also show my highlights on TV with Lucky Points","Mostrar mis datos en la TV con los puntos de la suerte");
    start.textContent=say("Start for ","Activar para ")+actor;
    stop.textContent=say("Stop & discard","Parar y borrar");
    clear.textContent=say("Clear","Borrar");
    const modes={
      prompt:say("Check the host computer for a microphone permission prompt.","Revisa el permiso del micrófono en el equipo."),
      live:say("TV mic live · Keep Home open.","Micrófono del equipo activo · Mantén Inicio abierto."),
      paused:say("Paused · Mic off until play resumes.","En pausa · Micrófono apagado hasta reanudar.")
    };
    const visibility=share.checked?say("TV if points are on + this phone.","TV si hay puntos y este teléfono."):say("Results on this phone only.","Resultados solo en este teléfono.");
    note.textContent=message || (run?(modes[phase]||say("Starting…","Iniciando…"))+" "+visibility:
      !access.ready?say("Open the TV screen on the host computer in Chrome.","Abre la pantalla de TV en Chrome en el equipo."):
      lastNp?.is_paused?say("Resume your song first.","Reanuda tu canción primero."):
      access.busy?say("A session is already in progress.","Ya hay una sesión activa."):visibility);
    const controls=[start,stop,reveal,clear].filter(el=>!el.hidden && !el.closest("[hidden]") && !el.disabled).map(el=>el.textContent);
    if(!choices.hidden && !share.disabled) controls.push(q("label span").textContent);
    if(!language.hidden && !language.disabled) controls.push("English / Español");
    guide.update({geek:panel.hidden?null:{text:note.textContent,controls}});
  }
  function reset(text="",notify=true) {
    generation++;
    if(notify && run && bus.connected) bus.emit("geek_signal",{id:run,event:"stop"});
    wake?.release().catch(()=>{});
    wake=null;
    clearInterval(beat);
    clearTimeout(expiration);
    busy=false;run=null;result=null;phase="";
    report.replaceChildren();
    share.checked=false;
    message=text;
    render();
  }
  function valid() {
    return panel.isConnected && !document.hidden && actor===getUserCookie() &&
      play===lastNp?.playback_id && bus.connected;
  }
  function keepAlive(){
    if(!run) return;
    if(!valid()) {reset();return;}
    const id=run;
    bus.timeout(3500).emit("geek_signal",{id,event:"beat"},(err,ok)=>{
      if(run===id && (err || !ok)) reset(say("Session ended.","Sesión finalizada."));
    });
  }
  start.onclick=async()=>{
    if(!valid() || busy || !play || run || access.mine!==play) return;
    const operator=window.clubFamily?.operator();
    if(operator && operator!==actor && !confirm(say(
      "Ask "+actor+" before starting. Does "+actor+" agree to live mic estimates "+(share.checked?"and TV highlights?":"on this phone only?"),
      "Pregúntale a "+actor+". ¿Acepta el análisis del micrófono "+(share.checked?"y los datos en la TV?":"solo en este teléfono?")))) return;
    const version=++generation;
    busy=true;message="";render();
    try {
      const answer=await call("phone","geek_start",{acting_as:actor,play,show:share.checked,language:language.value});
      if(version!==generation || !valid()) return;
      busy=false;run=answer.id;
      stayAwake(run);
      render();
      beat=setInterval(keepAlive,2000);
      bus.timeout(4000).emit("geek_signal",{event:"begin",id:run},(err,ok)=>{
        if(run===answer.id && (err || !ok)) reset(say("Try again during your song.","Intenta de nuevo durante tu canción."));
      });
    } catch(error) {if(version===generation) reset(error.message);}
    finally {if(version===generation && busy) reset();}
  };
  share.onchange=render;
  language.onchange=render;
  stop.onclick=()=>{reset(say("Stopped. Results discarded.","Datos borrados."));refresh();};
  clear.onclick=()=>reset();
  function showResult(){
    if(!result || document.hidden || actor!==getUserCookie()) {reset();return;}
    const meaning=document.createElement("p");
    meaning.className="geek-meaning";
    meaning.textContent=say("Your signature note had the most steady time. A span of 12 semitones is one octave.",
      "La nota favorita se mantuvo más tiempo en total. Doce semitonos forman una octava.");
    report.replaceChildren(ClubGeek.card(result,language.value),meaning);
    render();
  }
  reveal.onclick=showResult;
  function receive(data) {
    if(!run || data.id!==run) return;
    if(!valid()) {reset();return;}
    phase=data.event;
    if(["prompt","live","paused"].includes(phase)) {render();return;}
    const messages={
      quiet:say("No clear pattern this time. Try a closer mic next time!","No se detectaron notas claras. ¡Acércate al micrófono la próxima vez!"),
      blocked:say("Mic unavailable. Check microphone access in Chrome and system settings.","Revisa el permiso del micrófono en Chrome y en el equipo."),
      stop:say("Ended. No results kept.","Fin. Datos borrados.")
    };
    reset(messages[data.event]||"",false);
    if(data.event==="result" && data.stats) {
      result=data.stats;
      panel.open=true;
      if(data.shown && window.clubFamily?.operator()===actor) showResult();
      message=(data.shown?say("Highlights with Lucky Points.","También en la TV."):say("This phone only.","Solo en este teléfono."))+
        say(" Estimates include any music the mic hears. Clears in 90 seconds."," El micrófono puede captar música. Se borra en 90 segundos.");
      expiration=setTimeout(()=>reset(),90000);
      render();
    }
    refresh();
  }
  function leave(){
    access={};
    reset();
  }
  window.onPageSocket("geek",receive);
  window.onPageSocket("disconnect",leave);
  for(const event of ["restart","skip"]) window.onPageSocket(event,leave);
  const opts={signal:events.signal};
  window.addEventListener("offline",leave,opts);
  window.addEventListener("pagehide",leave,opts);
  document.addEventListener("visibilitychange",()=>{if(document.hidden) leave();},opts);
  panel.cleanup=()=>{events.abort();leave();};
  panel.update=(np)=>{
    const id=np?.playback_id;
    if(actor!==(getUserCookie()||"")) {
      actor=getUserCookie()||"";
      leave();
      refresh();
    }
    if(play!==id) {
      play=id;
      if(id || !result) {if(access.mine!==id) access={};reset();panel.open=false;}
    }
    if(result && np?.now_loading) reset();
    render();
  };
  panel.update(lastNp);
  return data=>{
    access=data||{};
    if((busy || run) && access.mine!==play) reset();
    if(!access.enabled && result) reset();
    render();
  };
};
