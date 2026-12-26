// No voices provided by a network service, and no synthesized audio uploads.
// Keep a single utterance at a time. A missed cue is never replayed over a song.
window.initClubEmcee = (bus, root) => {
  const synth=window.speechSynthesis;
  const music=document.getElementById("background-music");
  const badge=document.createElement("div");
  badge.className="emcee-live";
  badge.hidden=true;
  root.append(badge);
  const styles={
    club: {rate:1.02,pitch:1.04,
      en:["The tambourine is ready. Are you?","Make some noise for","The next singer is up. Take it away!"],
      es:["La pandereta ya está lista. ¿Y tú?","Un aplauso para","¡Es el turno de la próxima estrella!"]},
    sports:{rate:1.13,pitch:.96,
      en:["Live from the living room, it's karaoke time!","Now entering the arena","The next all-star is on deck!"],
      es:["¡En vivo desde la sala, llegó el karaoke!","Entra a la cancha","¡Que pase la próxima estrella!"]},
    space:{rate:.94,pitch:.88,
      en:["Mission control, prepare for liftoff.","Cleared for launch","Next singer, prepare for liftoff!"],
      es:["Control de misión, listos para despegar.","Permiso de despegue para","¡Que se prepare la próxima voz espacial!"]}
  };
  let options={}, elected=!bus, current, timer, restoreMusic=false, intro=0;
  let status="ready", lastReport="", lastJoke=-Infinity;
  function voices() {
    return (synth?.getVoices() || []).filter(v=>v.localService===true);
  }
  function voice(lang) {
    const matches=voices().filter(v=>v.lang.toLowerCase().split(/[-_]/)[0]===lang);
    return matches.find(v=>v.default) || matches[0];
  }
  function report(next=status,force=false) {
    status=next;
    if(!bus?.connected) return;
    const payload={visible:!document.hidden,en:!!voice("en"),es:!!voice("es"),status};
    const key=JSON.stringify(payload);
    if (key!==lastReport || force) bus.emit("emcee_ready",payload);
    lastReport=key;
  }
  function stop() {
    const previous=current;
    current=null;
    clearTimeout(timer);
    badge.hidden=true;
    if (previous) {
      previous.onend=previous.onerror=previous.onstart=null;
      synth.cancel();
    }
    if (restoreMusic) music.muted=false;
    restoreMusic=false;
  }
  function available() {
    const score=document.getElementById("score");
    return elected && !document.hidden && !root.hidden &&
      !root.matches(".game-night,.rolling,.wiping") &&
      !(score && !score.hidden && score.style.display!=="none") &&
      document.getElementById("screensaver")?.style.visibility!=="visible" &&
      !document.querySelector("#permissions-modal.is-active");
  }
  function say(text,lang,settings=options,test=false,after=null) {
    if (!elected || (!test && !settings.enabled)) return false;
    if (!available() || (test && !root.matches(".lobby:not(.ceremony)"))) {
      if (test) report("busy");
      return false;
    }
    stop();
    const selected=voice(lang);
    if (!selected || !window.SpeechSynthesisUtterance) {report("missing");return false;}
    // Strip control characters and markup, including embedded macOS speech commands.
    const clean=String(text).replace(/[<>\[\]\p{Cc}\p{Cf}]/gu," ").replace(/\s+/g," ").trim();
    if (!clean) return false;
    const line=current=new SpeechSynthesisUtterance(clean);
    line.isTest=test;
    const style=styles[settings.style] || styles.club;
    line.lang=selected.lang;
    line.voice=selected;
    line.volume=settings.volume/100;
    line.rate=style.rate;
    line.pitch=style.pitch;
    const fail=()=>{
      if(current!==line) return;
      stop();
      report("blocked");
    };
    line.onstart=()=>{
      if (current!==line) return;
      if (!available()) {stop();return;}
      if (music && !music.muted) {music.muted=true;restoreMusic=true;}
      badge.hidden=false;
      badge.textContent=lang==="es" ? "♫  Voz sintética" : "♫  Synthetic voice";
      clearTimeout(timer);
      timer=setTimeout(stop,9400);
    };
    line.onend=()=>{
      if (current!==line) return;
      current=null;
      stop();
      if(!after) report(test?"tested":"ready");
      after?.();
    };
    line.onerror=fail;
    timer=setTimeout(fail,2400);
    try { synth.speak(line); } catch {fail();return false;}
    return true;
  }
  function test(settings) {
    const demo=styles[settings.style];
    if (!demo) return;
    const play=lang=>say(demo[lang][0],lang,settings,true);
    if(settings.language==="duo") say(demo.en[0],"en",settings,true,()=>play("es"));
    else play(settings.language);
  }
  bus?.on("emcee_test",test);
  bus?.on("emcee_role",active=>{
    elected=active;
    if (!active) stop();
    else window.partyStage?.refreshStage?.();
  });
  bus?.on("connect",()=>report("ready",true));
  bus?.on("disconnect",()=>{elected=false;stop();});
  synth?.addEventListener?.("voiceschanged",()=>report("ready",true));
  document.addEventListener("visibilitychange",()=>{
    if(document.hidden) {stop();if(bus) elected=false;}
    report("ready",true);
  });
  window.addEventListener("pagehide",stop);
  const observer=new MutationObserver(()=>{ if (current && !available()) stop(); });
  for(const n of [root,document.getElementById("score"),document.getElementById("screensaver")])
    if(n) observer.observe(n,{attributes:true,attributeFilter:["hidden","style","class"]});
  report();
  return {
    test,stop,
    configure(settings) {
      options=settings || {};
      if (current && !current.isTest && (!options.enabled || (!options.names && current.named))) stop();
    },
    introduce(name) {
      const lang=options.language==="duo" ? (intro%2?"es":"en") : options.language;
      if(!options.enabled || !lang || !available()) return false;
      const words=styles[options.style][lang];
      const named=options.names && name && !/^(pikaraoke|randomizer)$/i.test(name);
      const ok=say(named ? words[1]+" "+name+"!" : words[2],lang);
      if(ok) {intro++;if (current) current.named=!!named;}
      return ok;
    },
    joke(text,lang) {
      if (performance.now()-lastJoke<25000) return;
      if (say(text,lang)) lastJoke=performance.now();
    },
    award(card) {
      const winner=options.names && !card.recap ? card.name+". " : "";
      if (say(card.title+". "+winner+card.line,card.lang||"en") && current) current.named=!!winner;
    }
  };
};
