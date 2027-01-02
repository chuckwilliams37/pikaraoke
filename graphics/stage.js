import {lightshow,planet} from "./lightshow.js";
import {skyway} from "./skyway.js";
import {valley} from "./valley.js";
// The same renderer moves between the idle stage and Lucky Points.
// Coordinates use Y up. The central third stays open for TV captions.
import * as T from "three";
import {seasonLayer} from "./seasons.js";
import {RoundedBoxGeometry} from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

function makeStage(pass) {
  const canvas = pass?.canvas ?? document.createElement("canvas");
  canvas.className = "concert";
  const gl = canvas.getContext("webgl2", {alpha:true, antialias:true}) ||
    canvas.getContext("webgl2", {alpha:true, antialias:false});
  if (!gl) return null;
  const renderer = new T.WebGLRenderer({canvas, context:gl, alpha:true, antialias:true});
  const camera = new T.PerspectiveCamera(44, 1, .1, 65);
  const scene = new T.Scene();
  const tau = 2*Math.PI;
  const pink = 0xff329b, mint = 0x23ffd8, violet = 0x8953ff, gold = 0xffbd28;
  const palette = [mint, pink, gold, violet, 0xff7040, 0x86deff];
  const enamel = color => new T.MeshStandardMaterial({color, metalness:.26, roughness:.27});
  const lamp = color => new T.MeshBasicMaterial({color});
  const steel = enamel(0x241946), ink = enamel(0x060727), ivory = enamel(0xfff2df);
  const amber = enamel(gold), bulb = lamp(0xffefab);
  const ball = new T.SphereGeometry(1, 48, 32);
  const bead = new T.SphereGeometry(1, 18, 12);
  const shapes = new Map();
  function reuse(key,make) {
    if (!shapes.has(key)) shapes.set(key,make());
    return shapes.get(key);
  }
  const block = new T.BoxGeometry();
  function place(parent, obj, x=0,y=0,z=0) {
    obj.position.set(x,y,z);
    parent.add(obj);
    return obj;
  }
  const group = (p,...xyz) => place(p,new T.Group(),...xyz);
  function mesh(p,geo,mat,...xyz) { return place(p,new T.Mesh(geo,mat),...xyz); }
  function orb(p,m,x,y,z,w,h=w,d=w) {
    const o = mesh(p,Math.max(w,h,d)<.14 ? bead : ball,m,x,y,z);
    o.scale.set(w,h,d);
    return o;
  }
  function box(p,m,x,y,z,w,h,d,r=0) {
    if (r) return mesh(p,reuse([w,h,d,r].join("/"),()=>new RoundedBoxGeometry(w,h,d,5,r)),m,x,y,z);
    const o = mesh(p,block,m,x,y,z);
    o.scale.set(w,h,d);
    return o;
  }
  function hoop(p,m,r,width,x=0,y=0,z=0) {
    return mesh(p,reuse([r,width].join("/"),()=>new T.TorusGeometry(r,width,12,r<.3?48:144)),m,x,y,z);
  }
  function star(p,m,r,x,y,z) {
    const outline = new T.Shape();
    for (let i=0;i<10;i++) {
      const a = i*tau/10, d = r*(i%2 ? .48 : 1);
      outline[i?"lineTo":"moveTo"](Math.sin(a)*d,Math.cos(a)*d);
    }
    outline.closePath();
    return mesh(p,new T.ExtrudeGeometry(outline,{depth:r*.2,bevelSize:r*.045,bevelThickness:r*.05,bevelSegments:2}),m,x,y,z);
  }

  scene.add(new T.HemisphereLight(0xffecff,0x6650ff,1.9));
  place(scene,new T.DirectionalLight(0xfff1d5,3.1),-4,8,5);
  place(scene,new T.DirectionalLight(0x55ddff,4),5,3,-4);
  place(scene,new T.DirectionalLight(0xff5daf,3),-6,2,-5);

  const sky = new T.BufferGeometry();
  const coords = [];
  for (let i=0;i<1300;i++) coords.push((Math.random()-.5)*58,Math.random()*19-6,-8-Math.random()*25);
  sky.setAttribute("position",new T.Float32BufferAttribute(coords,3));
  const stars = place(scene,new T.Points(sky,new T.PointsMaterial({size:.042,color:0xc5ccff})));
  const stage = group(scene);
  mesh(stage,new T.CylinderGeometry(9,9.5,.7,96),ink,0,-3.28,-1);
  for (let i=0;i<9;i++) {
    const ring = hoop(stage,lamp(i%3 ? 0x392584 : 0xb954ff),i+1,.017,0,-2.91,-1);
    ring.rotation.x = Math.PI/2;
  }
  const arches = [];
  for (let i=0;i<6;i++) {
    const mat = lamp(palette[i]);
    const arc = hoop(stage,mat,8+i*.5,.048,0,-2,-6-i*2);
    arches.push(arc);
  }
  const showLights=lightshow(scene,stage,palette,arches);
  const bar = new T.InstancedMesh(block, lamp(0xffffff), 64);
  const pose = new T.Object3D();
  for(let i=0;i<64;i++) bar.setColorAt(i,new T.Color().setHSL(.48+i/110,1,.56));
  stage.add(bar);
  const beams = [];
  for (const side of [-1,1]) {
    for (let i=0;i<4;i++) {
      const pivot = group(stage,side*(4.8+i*1.2),-2.9,-4);
      const m = new T.MeshBasicMaterial({color:palette[(i+(side+1))%6],transparent:true,
        opacity:.14,depthWrite:false,blending:T.AdditiveBlending,side:T.DoubleSide});
      mesh(pivot,new T.CylinderGeometry(1.6,.07,17,24,1,true),m,0,8.5,0);
      beams.push(pivot);
    }
  }

  const robots = [];
  function robot(side) {
    const accent = side<0 ? mint : pink, shell = enamel(accent), led = lamp(accent);
    const base = group(stage);
    const body = group(base,0,.94,0);
    const head = group(body,0,1.42,0);
    box(body,shell,0,.34,0,1.17,1.17,.81,.27);
    box(body,ink,0,.34,.39,.78,.58,.14,.08);
    star(body,bulb,.21,0,.34,.47);
    box(head,ivory,0,0,0,1.93,1.38,1.21,.43);
    box(head,ink,0,0,.42,1.77,1.15,.58,.27);
    const eyes = [];
    const arms = [];
    for (const d of [-1,1]) {
      eyes.push(orb(head,led,.39*d,.08,.718,.098,.19,.05));
      box(head,shell,1*d,0,0,.34,.81,.81,.16);
      box(head,amber,1.19*d,0,0,.13,.48,.48,.06);
      for(let i=0;i<3;i++) orb(head,bulb,d*(.33+i*.084),-.188,.716,.024,.015,.012);
      for(let j=0;j<3;j++) box(head,ink,d*1.263,.105*(j-1),0,.012,.034,.26);
      box(base,steel,.34*d,.58,0,.3,.75,.3,.12);
      box(base,ivory,.38*d,.21,.08,.58,.39,.86,.16);
      const arm = group(body,d*.62,.61,0);
      orb(arm,steel,0,-.33,0,.16,.49,.16);
      orb(arm,ivory,0,-.8,0,.27);
      if (d===-side) {
        const mic = group(arm,0,-.82,.08);
        box(mic,steel,0,0,.23,.16,.16,.83,.07);
        orb(mic,amber,0,0,.71,.23);
        for(let j=-2;j<=2;j++) hoop(mic,steel,.231-j*j*.008,.009,0,0,.71+j*.059);
      }
      arms.push(arm);
    }
    const smile = new T.CatmullRomCurve3([new T.Vector3(-.19,-.16,.73),
      new T.Vector3(0,-.26,.73),new T.Vector3(.19,-.16,.73)]);
    mesh(head,new T.TubeGeometry(smile,12,.035,6,false),bulb);
    hoop(head,shell,.98,.085,0,0,-.06);
    const crown = group(head,0,.98,0);
    robots.push({head,crown,side});
    for (let i=-1;i<=1;i++) {
      const tip = mesh(crown,new T.ConeGeometry(.27,.58,5),amber,i*.32,.21,0);
      tip.rotation.z=-i*.29;
      orb(crown,bulb,i*.4,.5,0,.066);
    }
    for(let j=0;j<12;j++){
      const a=j*tau/12;
      orb(base,j%2?bulb:led,1.58*Math.cos(a),-.17,1.58*Math.sin(a),.072);
    }
    const deck = mesh(base,new T.CylinderGeometry(1.49,1.7,.31,42),steel,0,-.15,0);
    hoop(deck,led,1.61,.044).rotation.x=Math.PI/2;
    return (t,beat,power,span,mode)=>{
      const b = beat+side*.55;
      base.position.set(side*span,-2.38+.1*Math.sin(b),Math.sin(t+side)*.32);
      base.rotation.y=-side*.32+Math.sin(b*.48)*.32;
      body.position.y = .96+Math.abs(Math.sin(b))*(.13+power*.25);
      body.rotation.z = Math.sin(b)*.15;
      head.rotation.set(.07*Math.sin(b*2),.28*Math.sin(b*.6),-.14*Math.cos(b));
      eyes.forEach(e=>e.scale.y = Math.sin(t*2.33+side)>.986 ? .026 : .18);
      arms.forEach((a,i)=>{
        a.rotation.z=(i ? 1:-1)*(1.15+Math.sin(b+i*2)*.72+power*.77);
        a.rotation.x=-.68+.38*Math.sin(t*3+i);
      });
      crown.visible=power>.68 || mode===2;
    };
  }
  const dancers = [-1,1].map(robot);
  const props = [];
  // Saturn with a belt of orbiting moons, a rotating vinyl record and a gold star.
  const saturn = group(stage);
  const globe=planet();saturn.add(globe);
  for(let i=0;i<4;i++) hoop(saturn,lamp(palette[i]),1.28+i*.15,.052).rotation.x=1.22;
  for(let i=0;i<6;i++) orb(saturn,enamel(palette[i]),2.15*Math.cos(i*tau/6),0,2.15*Math.sin(i*tau/6),.13);
  const record=group(stage);
  mesh(record,new T.CylinderGeometry(1.3,1.3,.17,128),steel).rotation.x=Math.PI/2;
  for(let i=0;i<8;i++) hoop(record,lamp(i===7?pink:0x614199),.51+i*.11,.018,0,0,.09);
  orb(record,enamel(pink),0,0,.08,.48,.48,.08);
  orb(record,bulb,0,0,.18,.11);
  for(let i=0;i<3;i++) star(record,amber,.26,Math.cos(i*tau/3)*1.04,Math.sin(i*tau/3)*1.04,.1);
  const medal=group(stage);
  star(medal,amber,1.29,0,0,0);
  hoop(medal,bulb,1.51,.05);
  // Diamond studs and a chased gold rim.
  for(let j=0;j<24;j++){
    const a=j*tau/24;
    orb(medal,j%3?amber:bulb,1.39*Math.cos(a),1.39*Math.sin(a),.09,j%3?.054:.092);
  }
  star(medal,bulb,.91,0,0,.21);
  star(medal,enamel(0xff5a27),.65,0,0,.35);
  for(let j=0;j<18;j++) hoop(record,lamp(0x403161),.54+j*.04,.006,0,0,.089);
  props.push(saturn,record,medal);
  const decorate = seasonLayer("concert",{stage,robots,arches,saturn,record,medal});

  const ribbons = new T.InstancedMesh(block,lamp(0xffffff),420);
  const pieces = Array.from({length:420},(_,i)=>{
    ribbons.setColorAt(i,new T.Color(palette[i%6]));
    return [Math.random(),Math.random(),Math.random(),Math.random()];
  });
  ribbons.frustumCulled = bar.frustumCulled = false;
  scene.add(ribbons);
  let voyage, film, outdoors,serial=0,forced=false;
  let frame, last=0, parent, mode, power;
  // Keep the GPU budget bounded on televisions with slow integrated graphics.
  let quality=1, slowFrames=0, fastFrames=0;
  // Three.js restores its internal state first. Let the current owner restart
  // only if it still wants this canvas when the context comes back.
  let lost=false;
  function suspend() {
    lost=true;
    cancelAnimationFrame(frame);
    canvas.remove();
    parent?.classList.remove("in-concert","sky-film");
    parent?.dispatchEvent(new CustomEvent("club-webgl",{detail:false}));
  }
  canvas.addEventListener("webglcontextlost",event=>{
    event.preventDefault();
    suspend();
  });
  canvas.addEventListener("webglcontextrestored",()=>{
    lost=false;
    parent?.dispatchEvent(new CustomEvent("club-webgl",{detail:true}));
  });
  function draw(ms) {
    try { drawFrame(ms); }
    catch { suspend(); }
  }
  function drawFrame(ms) {
    if (!canvas.isConnected || parent.hidden || parent.style.display==="none") return;
    if(!pass) {
      frame=requestAnimationFrame(draw);
      if(ms-last<32 || document.hidden) return;
    }
    const dt=ms-last;
    // React quickly to sustained heavy frames while ignoring the first frame
    // after an inactive tab or a song. Leave caption rendering at full size.
    slowFrames=dt>57 && dt<1000 ? slowFrames+(dt>105?3:1) : 0;
    fastFrames=dt<39?fastFrames+1:0;
    if (slowFrames>12) {quality=Math.max(.56,quality-.14);slowFrames=0;}
    if (fastFrames>180) {quality=Math.min(1,quality+.07);fastFrames=0;}
    last=ms;
    const w=innerWidth,h=innerHeight;
    if(pass)quality=1;
    const scale=pass ? 1 : quality*Math.min(devicePixelRatio || 1,2560/w,1440/h,1.5);
    if (canvas.width!==Math.floor(w*scale) || canvas.height!==Math.floor(h*scale)) {
      renderer.setSize(w*scale,h*scale,false);
      camera.aspect=w/h;
      camera.updateProjectionMatrix();
    }
    const t=ms*.001, beat=t*(3.6+power*3.6);
    if (mode>=6) {
      voyage.draw(renderer,camera,t,mode===7?1:0,film);
      return;
    }
    if (mode>=3) {
      outdoors ??= valley();
      outdoors(renderer,camera,t,mode-3,serial,forced,quality);
      return;
    }
    camera.position.set(Math.sin(t*.42)*.7,1.1+Math.sin(t*.63)*.36,11.6+Math.cos(t*.54)*.42);
    camera.lookAt(0,-.25,0);
    const span=Math.min(6.1,camera.aspect*3.36);
    stars.rotation.z=t*.013;globe.rotation.y=t*.38;
    dancers.forEach(fn=>fn(t,beat,power,span,mode));
    props.forEach((p,i)=>{
      p.visible=i===mode;
      p.position.set(0,2.46+.16*Math.sin(t*1.8),-1);
      p.rotation.set(.21*Math.cos(t),i===0?t:Math.sin(t)*.52,i===1?t:-.25+.22*Math.sin(t));
    });
    beams.forEach((p,i)=>p.rotation.z=.23*Math.sin(t*1.3+i*1.4)+(i<4?1:-1)*.14);
    arches.forEach((p,i)=>{
      p.position.y=-2.5+.28*Math.cos(t*1.4+i*.5);
      p.material.color.setHSL((.55+i*.045+mode*.09+t*.02)%1,1,.47);
    });
    pose.rotation.set(0,0,0);
    for (let i=0;i<64;i++) {
      const height=.3+Math.abs(Math.sin(beat+i*.3)+.45*Math.sin(i*1.7+t*7))*(.9+.15*power);
      pose.position.set((i-31.5)*.42,-2.92+height/2,-5);
      pose.scale.set(.34,height,.42);
      pose.updateMatrix();
      bar.setMatrixAt(i,pose.matrix);
    }
    bar.instanceMatrix.needsUpdate=true;
    ribbons.count=power>0 ? Math.floor(420*power) : 0;
    for(let i=0;i<ribbons.count;i++){
      const [x,y,z,v]=pieces[i];
      pose.position.set((x-.5)*18+Math.sin(t*2+i)*.55,6-((y+t*(.18+.19*v))%1)*11,z*7-4);
      pose.rotation.set(i+t*5,t*4+i,t*3*x);
      pose.scale.set(.055,.15,.014);
      pose.updateMatrix();
      ribbons.setMatrixAt(i,pose.matrix);
    }
    ribbons.instanceMatrix.needsUpdate=true;
    decorate(t,mode);
    showLights(t,mode,power);
    renderer.render(scene,camera);
  }
  // The benchmark drives the original stage, with its real materials and rigs.
  // Give the common probe control of scheduling and exact backing dimensions.
  if(pass){
    parent=canvas.parentElement;
    mode=pass.mode;
    power=pass.power;
    if(mode>=6) voyage=skyway();
    return {device:gl,draw:drawFrame};
  }
  return (target,sceneIndex,intensity,visitor,video)=>{
    cancelAnimationFrame(frame);
    parent?.classList.remove("in-concert");
    parent=target;
    if (lost || gl.isContextLost()) return false;
    if (sceneIndex>=6) voyage ??= skyway();
    film=video;
    voyage?.mount(video);
    serial++;
    forced=visitor;
    if (!target) { canvas.remove(); return false; }
    last=performance.now()-32;
    mode=sceneIndex;
    power=intensity;
    parent.prepend(canvas);
    parent.classList.add("in-concert");
    frame=requestAnimationFrame(draw);
    return true;
  };
}

window.createStagePass=options=>makeStage(options);
let render;
window.concert = (target, sceneIndex=-1, intensity=0, visitor=false, video=null) => {
  if (target && matchMedia("(prefers-reduced-motion: reduce)").matches) {
    render?.(null);
    return false;
  }
  try {
    if (target && render===undefined) render=makeStage();
    return !!render?.(target,sceneIndex,intensity,visitor,video);
  } catch {
    render=null;
    return false;
  }
};
