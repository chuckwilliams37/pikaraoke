// The out-going video holds its last frame until the panels cover the cut.
window.clubWipe = (stage, swap) => {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
    swap();
    return;
  }
  stage.querySelector(".club-wipe")?.remove();
  const bumper=document.createElement("div");
  bumper.className="club-wipe";
  bumper.setAttribute("aria-hidden","true");
  bumper.innerHTML=`<div></div><div></div><aside>
    <svg viewBox="0 0 320 270" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="club-metal" x2="0" y2="1">
          <stop stop-color="#fffbe8"/><stop offset=".3" stop-color="#ffcf54"/>
          <stop offset=".52" stop-color="#ff8e1a"/><stop offset=".55" stop-color="#fff4b3"/>
          <stop offset="1" stop-color="#e59216"/>
        </linearGradient>
      </defs>
      <g stroke="url(#club-metal)" stroke-width="7" fill="#110b38">
        <path d="M58 40L160 9 262 40 256 174Q238 222 160 259Q82 222 64 174Z"/>
        <path d="M11 96L309 76 291 155 22 174Z"/>
      </g>
      <g fill="url(#club-metal)" font-family="system-ui,sans-serif" text-anchor="middle" font-weight="1000">
        <text x="160" y="72" font-size="36">✦ ★ ✦</text>
        <text x="160" y="142" transform="rotate(-4 160 132)" font-size="46" letter-spacing="-2" textLength="250" lengthAdjust="spacingAndGlyphs">KARAOKE</text>
        <text x="163" y="203" letter-spacing="6" font-size="36">CLUB</text>
      </g>
    </svg></aside><i></i>`;
  stage.append(bumper);
  stage.classList.add("wiping");
  let cut=setTimeout(()=>{ cut=null; swap(); },490);
  let done=false;
  const finish=()=>{
    if(done) return;
    done=true;
    if (cut) {clearTimeout(cut);cut=null;swap();}
    bumper.remove();
    stage.classList.remove("wiping");
    clearTimeout(end);
  };
  const end=setTimeout(finish,1550);
  return finish;
};
