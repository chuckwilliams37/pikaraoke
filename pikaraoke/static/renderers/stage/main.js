import {due, error, frame} from "../probe.js";
import {sample, scene, season} from "../stage-pass.js";

async function run(){
  if(!Number.isInteger(scene) || scene<0 || scene===8 || scene>9) throw Error("Unknown scene");
  const effects=await sample();
  const canvas=document.querySelector("canvas");
  const pass=window.createStagePass({canvas,mode:scene===9?-1:scene,power:effects.power});
  if(!pass)throw Error("WebGL2 unavailable");
  addEventListener("pagehide",()=>pass.device.getExtension("WEBGL_lose_context")?.loseContext(),{once:true});
  async function tick(ms){
    if(!due(ms))return requestAnimationFrame(tick);
    document.documentElement.dataset.clubSeason=season();
    pass.draw(ms);
    effects.draw(ms);
    if(await frame(pass.device)) requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
}
run().catch(e=>error(e.message));
