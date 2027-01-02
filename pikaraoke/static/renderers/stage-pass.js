// Both backends get the same scene ID, decorations and silent sample score.
const params=new URLSearchParams(location.search);
export const scene=Number(params.get("scene")??8);
export const season=()=>window.frameElement?.dataset.season ?? params.get("season") ?? "";
export async function sample(){
  if(scene!==9 || params.has("actual"))return {power:0,draw(){}};
  const panel=document.createElement("section");
  panel.id="score";
  panel.innerHTML='<canvas id="fireworks"></canvas><div>LUCKY POINTS · SAMPLE</div><strong>96</strong>';
  document.body.append(panel);
  const style=document.createElement("style");
  style.textContent=`
    #score{position:absolute;inset:0;text-align:center;color:#fff;font:900 3.5vh system-ui;
      text-shadow:0 .7vh 1vh #13042f;letter-spacing:.12em;padding-top:23vh}
    #score strong{display:block;color:#ffdf68;font-size:29vh;line-height:1.2;text-shadow:0 1vh #913916,0 2vh 5vh #040124}
    #fireworks{position:absolute;inset:0;z-index:-1}
    #score{isolation:isolate}
    #lucky-badge{font-size:4vh;color:#fff19d;text-transform:uppercase}`;
  document.head.append(style);
  await import("../fireworks.js");
  let draw=window.LuckyShow.play(96,true),start;
  return {power:.97,draw(ms){
    start??=ms;
    if(ms-start>=6500){start=ms;draw=window.LuckyShow.play(96,true);}
    draw(ms-start);
  }};
}
