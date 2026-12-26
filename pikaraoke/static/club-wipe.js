// One animation clock drives both the moving panels and the covered video cut.
(() => {
  const durations=[0,750,1500,2000];
  let duration=1500, last=-Infinity;
  const running=new Map();
  const reduced=()=>window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  function wipe(stage,swap) {
    running.get(stage)?.();
    if (!duration || reduced()) {swap();return;}
    const ms=duration;
    const bumper=document.createElement("div");
    bumper.className="club-wipe";
    bumper.style.setProperty("--wipe-ms",ms+"ms");
    bumper.setAttribute("aria-hidden","true");
    bumper.innerHTML='<div></div><div></div><b></b><aside></aside><i></i>';
    const custom=typeof PikaraokeConfig!=="undefined" && PikaraokeConfig.clubName;
    if(custom && custom!=="Chuck & Deborah’s Karaoke Club") {
      const label=bumper.querySelector("aside");
      label.className="custom-crest";
      label.textContent=custom;
    }
    const burst=bumper.querySelector("b");
    for(let n=0;n<24;n++){
      const star=document.createElement("span");
      star.style.setProperty("--angle",n*15+"deg");
      star.style.setProperty("--reach",(n%2 ? 95:71)+"vmax");
      star.style.setProperty("--size",(n%3?4:8)+"vmin");
      star.style.setProperty("--delay",((n%3)*ms*.038)+"ms");
      burst.append(star);
    }
    stage.append(bumper);
    stage.classList.add("wiping");
    let cut=setTimeout(()=>{cut=null;swap();},ms*.32);
    let done=false;
    const finish=()=>{
      if(done) return;
      done=true;
      if (cut) {clearTimeout(cut);cut=null;swap();}
      bumper.remove();
      stage.classList.remove("wiping");
      running.delete(stage);
      clearTimeout(end);
    };
    const end=setTimeout(finish,ms);
    running.set(stage,finish);
    return finish;
  }
  wipe.duration=()=>duration;
  wipe.speed=ms=>{
    if(durations.includes(ms)) duration=ms;
    if(!duration) wipe.clear();
  };
  wipe.clear=()=>{for(const finish of [...running.values()]) finish();};
  window.matchMedia?.("(prefers-reduced-motion: reduce)")?.addEventListener?.("change",event=>{
    if(event.matches) wipe.clear();
  });
  // Song and game handoffs never defer the playback or round clock. Use the
  // body because the actual party layer is hidden during the score and load.
  wipe.sting=(force=false)=>{
    if(!duration || document.hidden || reduced() || !window.partyStage) return;
    if(!force && performance.now()-last<duration+350) return;
    last=performance.now();
    wipe(document.body,()=>{});
  };
  window.clubWipe=wipe;
})();
