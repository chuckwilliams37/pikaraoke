import {visitors} from "./visitors.js";
import * as T from "three";
import {seasonLayer} from "./seasons.js";
import {mergeGeometries} from "three/examples/jsm/utils/BufferGeometryUtils.js";

// Merge the static low-poly landscape into one vertex-coloured draw call.
export function valley() {
  const world=new T.Scene();
  let seed=82465;
  function random(){seed=seed*16807%2147483647;return seed/2147483647;}
  const rock=new T.IcosahedronGeometry(1,1), shard=new T.IcosahedronGeometry(1,0);
  const fir=new T.ConeGeometry(1,1,8).toNonIndexed();
  const chunks=[];
  const v=new T.Vector3(), tint=new T.Color();
  function shape(g,color,x,y,z,w,h,d,roll=0) {
    const a=g.clone();
    a.deleteAttribute("uv");
    a.scale(w,h,d).rotateZ(roll).translate(x,y,z);
    const count=a.attributes.position.count;
    const colors=new T.BufferAttribute(new Float32Array(3*count),3);
    for(let i=0;i<count;i+=3) {
      tint.set(color).multiplyScalar(.78+.29*random());
      for(let j=0;j<3;j++) colors.setXYZ(i+j,tint.r,tint.g,tint.b);
    }
    a.setAttribute("color",colors);
    chunks.push(a);
    return a;
  }

  // Ridgelines fall toward the valley mouth. High faces get broken snow caps.
  for(let layer=0;layer<3;layer++){
    for(let i=-7;i<=7;i++) {
      const x=i*6+random()*3, z=-32+layer*9+random()*3;
      const h=(3+Math.min(1,Math.abs(x)/19)*(5+random()*7))*(1-layer*.24);
      const g=new T.ConeGeometry(1,1,32,19).toNonIndexed();
      const p=g.attributes.position;
      const lean=random()*4-2;
      for(let j=0;j<p.count;j++){
        v.fromBufferAttribute(p,j);
        const wobble=1+.24*Math.sin(v.x*18+v.y*7+v.z*19);
        p.setXYZ(j,v.x*wobble+lean*v.y*.16,v.y+.065*Math.sin(v.x*7+v.z*11),v.z*wobble);
      }
      const m=shape(g,[0x5265a3,0x405c82,0x215067][layer],x,h*.45-1,z,9,h,6);
      const col=m.attributes.color;
      for(let j=0;j<p.count;j+=3) {
        if(m.attributes.position.getY(j)>h*(.53+random()*.16) && h>7.4) {
          for(let k=j;k<j+3;k++) col.setXYZ(k,.83,.91,1);
        }
      }
    }
  }
  function pine(x,y,z,h) {
    shape(fir,0x532d34,x,y+h*.25,z,h*.054,h*.68,h*.054);
    for(let j=0;j<3;j++) {
      const r=h*(.24-j*.042);
      shape(fir,[0x074849,0x08705c,0x299969][j],x,y+h*(.38+j*.21),z,r,h*.53,r);
    }
  }
  for(const sign of [-1,1]){
    for(let i=0;i<7;i++){
      const z=3-i*3;
      const x=sign*(9+i*.73+random()*2);
      shape(rock,0x295c54,x,-.45,z,4.6,1.13,3.5);
      shape(rock,0x468a58,x,.09,z,4.12,.77,3.1);
      for(let j=0;j<9;j++)pine(x+random()*5-2.5,.63,z+random()*2-1,1+random()*3.7);
      for(let j=0;j<6;j++)shape(shard,0x597581,x-sign*(3.2+random()*1.6),0,z+random()*2,.7,.24+random()*.5,.73);
    }
    for(let i=0;i<46;i++){
      const x=sign*(3.2+random()*3.5), z=5.3+random()*2;
      const h=.43+random()*1.14;
      shape(shard,random()>.48?0x4cad61:0xaad862,x,.05,z,.12,h,.18,random()-.5);
      if(i%3===0)shape(rock,i%2?0xff8bb8:0xffc844,x,h*.52,z,.12,.11,.12);
    }
  }
  // Layered banks of reeds, waxy lily pads and radial water lilies.
  const petal=new T.SphereGeometry(1,10,6).toNonIndexed();
  for(const side of [-1,1]){
    for(let j=0;j<24;j++){
      const x=side*(3.2+random()*2.4),z=random()*5;
      const r=.12+random()*.22;
      shape(petal,0x28876b,x,.046,z,r,.028,r*.83);
      if(j%4) continue;
      for(let m=0;m<12;m++){
        const a=m*Math.PI/6;
        const leaf=shape(petal,m%2?0xff94c1:0xffedf3,0,0,0,.045,.075,.118);
        leaf.rotateX(-.53).rotateY(a).translate(x+.086*Math.sin(a),.113,z+.086*Math.cos(a));
      }
      shape(rock,0xffc83c,x,.18,z,.067,.06,.067);
    }
    for(let j=0;j<40;j++){
      const x=side*(4.8+random()*2.1),z=1+random()*4;
      const h=.47+random();
      shape(fir,0x89c642,x,h*.5,z,.036,h,.045);
      shape(petal,0xd68839,x,h,z,.052,.16,.045);
    }
  }
  const terrain=mergeGeometries(chunks);
  terrain.computeVertexNormals();
  const stone=new T.MeshStandardMaterial({vertexColors:true,flatShading:true});
  // Object-space strata and mineral grain stay anchored during the camera move.
  stone.onBeforeCompile=program=>{
    program.vertexShader="varying vec3 rockPos;\n"+program.vertexShader.replace("#include <begin_vertex>","#include <begin_vertex>\nrockPos=position;");
    program.fragmentShader="varying vec3 rockPos;\n"+program.fragmentShader.replace("#include <color_fragment>",`
      #include <color_fragment>
      float seam=rockPos.y+sin(rockPos.x*.59+rockPos.z)*.31;
      float fleck=fract(sin(dot(floor(rockPos*38.),vec3(12.98,78.23,35.7)))*4519.);
      diffuseColor.rgb*=.96+.10*sin(seam*20.+sin(seam*17.))+.16*fleck;
    `);
  };
  world.add(new T.Mesh(terrain,stone));
  const hemi=new T.HemisphereLight(0xfffdff,0x92b4be,1.65);
  const sun=new T.DirectionalLight(0xffddaa,2.2);
  sun.position.set(-12,11,4);
  world.add(hemi,sun);

  const reflection=new T.WebGLRenderTarget(960,540);
  const reflected=new T.PerspectiveCamera();
  const uniforms={mirror:{value:reflection.texture},time:{value:0},high:{value:new T.Color()},low:{value:new T.Color()},
    deep:{value:new T.Color()},sunX:{value:-.35},night:{value:0}};
  const finish = `
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  `;
  const sky=new T.Mesh(new T.SphereGeometry(55,40,20),new T.ShaderMaterial({
    uniforms,side:T.BackSide,depthWrite:false,
    vertexShader:`varying vec3 dir;
    void main(){dir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec3 dir; uniform vec3 low,high;uniform float time,sunX,night;
    float hash(vec2 p){vec3 a=fract(p.xyx*.1031);a+=dot(a,a.yzx+33.33);return fract((a.x+a.y)*a.z);}
    float noise(vec2 p){vec2 f=fract(p),i=floor(p);f=f*f*(3.-2.*f);
      return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
    void main(){
      vec3 d=normalize(dir);
      vec3 c=mix(low,high,smoothstep(-.04,.35,d.y));
      float sunDist=distance(d,normalize(vec3(sunX,.16,-1.)));
      vec2 q=vec2(d.x*4.5+time*.029,d.y*9.+d.z);
      float n=noise(q)*.52+noise(q*2.21)*.25+noise(q*4.5)*.14+noise(q*9.2)*.065+noise(q*23.)*.035;
      float opacity=smoothstep(.45,.74,n)*(1.-night*.9);
      vec3 cloud=mix(low*1.5,vec3(.98,.87,.94),smoothstep(.5,.83,n));
      c=mix(c,cloud,opacity);
      c+=mix(vec3(1.,.55,.18),vec3(.15,.54,1.),night)*exp(-10.*sunDist)*1.8;
      c=mix(c,vec3(1.,.97,.76),1.-smoothstep(.049,.051,sunDist));
      vec2 field=d.xy*154.;
      float star=hash(floor(field));
      c+=night*step(.964,star)*(1.-smoothstep(.01,.19,length(fract(field)-.5)))*(.65+.35*sin(time+star*993.));
      for(int i=0;i<2;i++){
        float f=float(i);
        float veil=.18+.09*f+.055*sin(d.x*7.+time*.35+f)+.039*sin(d.x*14.-time*.24);
        float distanceY=d.y-veil;
        c+=night*mix(vec3(.03,.87,.61),vec3(.45,.1,.95),f)*exp(-abs(distanceY)*13.)*
          smoothstep(-.023,.009,distanceY)*(.45+.55*noise(vec2(d.x*112.,time*.5)));
      }
      gl_FragColor=vec4(c,1.);
      ${finish}
    }`
  }));
  world.add(sky);
  const water=new T.Mesh(new T.PlaneGeometry(72,56,272,180),new T.ShaderMaterial({
    uniforms,
    vertexShader:`uniform float time; varying vec4 clip; varying vec3 pos;
    void main(){
      pos=position;
      pos.z+=.036*sin(pos.x*1.6+pos.y*3.+time*2.)+.022*sin(pos.y*4.3-time);
      clip=projectionMatrix*modelViewMatrix*vec4(pos,1.); gl_Position=clip;
    }`,
    fragmentShader:`uniform sampler2D mirror;uniform vec3 deep,low;uniform float sunX,time; varying vec4 clip; varying vec3 pos;
    void main(){
      float w=sin(9.*pos.y+time*1.7+sin(pos.x*3.+time)+2.*sin(4.*pos.y+pos.x));
      float shimmer=sin(pos.y*29.+sin(pos.x*5.+time)+time*2.);
      float reflection=pos.x/max(1.,pos.y+22.)-sunX+.027*w;
      float glint=exp(-abs(reflection)*17.)*(.54+.42*shimmer);
      vec3 c=mix(deep,low,.15+.14*w+.18*smoothstep(-18.,16.,pos.y));
      vec2 uv=clip.xy/clip.w*.5+.5;
      vec2 ripple=vec2(shimmer*.005,w*.014+.004*shimmer)*(1.3-uv.y);
      vec3 reflected=texture2D(mirror,clamp(vec2(uv.x,1.-uv.y)+ripple,.002,.998)).rgb;
      c=mix(c,reflected,.32+.53*smoothstep(.02,.42,uv.y));
      c+=vec3(.04,.30,.26)*smoothstep(.5,1.,shimmer)*.18;
      c+=vec3(1.,.83,.48)*glint+vec3(.35,.57,.68)*smoothstep(.95,1.,w)*max(0.,shimmer);
      gl_FragColor=vec4(c,1.);
      ${finish}
    }`
  }));
  water.rotation.x=-Math.PI/2;
  water.position.z=-10;
  world.add(water);
  const flies=new T.BufferGeometry(),xyz=[];
  for(let i=0;i<260;i++) xyz.push((random()-.5)*18,.18+random()*2.9,random()*11-6);
  flies.setAttribute("position",new T.Float32BufferAttribute(xyz,3));
  const sparks=new T.Points(flies,new T.PointsMaterial({color:0xffef84,size:.037,transparent:true}));
  world.add(sparks);
  const birds=[];
  for(let i=0;i<8;i++){
    const bird=new T.Group();world.add(bird);
    const mat=new T.MeshBasicMaterial({color:0x172139,side:T.DoubleSide});
    const body=new T.Mesh(shard,mat);body.scale.set(.24,.068,.085);bird.add(body);
    const wings=[];
    for(const d of [-1,1]){
      const wing=new T.BufferGeometry();
      wing.setAttribute("position",new T.Float32BufferAttribute([
        .17,0,0,-.12,0,0,.13,.14,.32*d, -.12,0,0,-.13,.03,.7*d,.13,.14,.32*d],3));
      const obj=new T.Mesh(wing,mat);bird.add(obj);wings.push(obj);
    }
    birds.push({bird,wings});
  }
  // A pair of ducks paddle in the near water, with trailing ripples.
  const plumage=new T.SphereGeometry(1,36,24);
  const ducks=[];
  for(let i=0;i<2;i++){
    const duck=new T.Group();world.add(duck);
    function part(color,x,y,w,h,d) {
      const m=new T.Mesh(plumage,new T.MeshStandardMaterial({color,roughness:.46}));
      m.position.set(x,y,0);m.scale.set(w,h,d);duck.add(m);
      return m;
    }
    part(0xfff4d1,0,.15,.44,.23,.29);
    part(i?0xffc340:0x08786d,.26,.41,.199,.205,.193);
    part(0xff9224,.45,.38,.17,.063,.12);
    part(0x131324,.32,.455,.043,.044,.195);
    part(0xffffff,.336,.468,.013,.013,.201);
    part(0xfffbda,.237,.282,.18,.042,.185);
    part(0x3d3050,-.361,.211,.18,.058,.14).rotation.z=-.37;
    part(0xd59d69,-.06,.18,.32,.15,.312);
    const waves=[];
    for(let j=0;j<3;j++){
      const ring=new T.Mesh(new T.RingGeometry(.96,1,36),new T.MeshBasicMaterial({color:0xcaffff,transparent:true,opacity:.45}));
      ring.rotation.x=-Math.PI/2;
      duck.add(ring);waves.push(ring);
    }
    ducks.push({duck,waves});
  }
  world.fog=new T.FogExp2(0xffd9ab,.033);
  const themes=[
    [0x3385d5,0xffe2ae,0x096682,0xfff4db],
    [0x7745b7,0xff985b,0x3e387c,0xffc27c],
    [0x09082c,0x466999,0x071841,0x8a92ff]
  ];
  const visit=visitors(world);
  const decorate = seasonLayer("valley",{world,ducks});
  let lastReflection=-Infinity, lastScene;
  return (renderer,camera,t,k,serial,forced,quality)=>{
    visit(t,serial,forced);
    const [high,low,deep,light]=themes[k];
    uniforms.high.value.set(high); uniforms.low.value.set(low);
    uniforms.deep.value.set(deep);uniforms.time.value=t;uniforms.night.value=Number(k===2);
    uniforms.sunX.value=k===1?.34:-.34;
    world.fog.color.set(low);
    sun.color.set(light);hemi.intensity=[1.6,1,.37][k];sun.intensity=k===2?.54:2;
    camera.position.set(Math.sin(t*.13)*1.1,3+.23*Math.sin(t*.21),12+Math.cos(t*.16)*.7);
    camera.lookAt(0,1,-6);
    sky.position.copy(camera.position);
    sparks.visible=k!==0;
    sparks.position.set(Math.sin(t*.63)*.42,.15*Math.cos(t*.8),Math.cos(t*.35)*.8);
    sparks.material.opacity=.64+.3*Math.sin(t*2.1);
    birds.forEach(({bird,wings},i)=>{
      bird.position.set(((t*1.65+i*1.38)%30)-15,4.2+.75*Math.sin(i*.53+t*.43),-5-Math.abs(i-4)*1.3);
      bird.rotation.y=-.39;
      wings[0].rotation.x=Math.sin(t*5+i)*.64;wings[1].rotation.x=-wings[0].rotation.x;
    });
    ducks.forEach(({duck,waves},i)=>{
      const a=t*.16-i*.22;
      duck.position.set(Math.sin(a)*4.7,.04+.035*Math.sin(t*3+i),1.6+.67*Math.cos(a)+i*.7);
      duck.rotation.y=Math.atan2(.67*Math.sin(a),4.7*Math.cos(a));
      waves.forEach((r,j)=>{
        const s=(t*.65+j/3)%1;
        r.scale.set(.45+s*.84,.25+.33*s,1);
        r.position.set(-s,.055,0);r.material.opacity=.54*(1-s);
      });
    });
    decorate(t,k);
    // Reflections move more slowly than surface waves. On slower TVs reuse
    // the previous pass every other frame, unless the scene just changed.
    if(quality>=.85 || lastScene!==serial || t-lastReflection>=.064) {
      lastScene=serial;
      lastReflection=t;
      const width=quality<.85 ? 576 : 960;
      reflection.setSize(width,width*9/16);
      reflected.copy(camera);
      reflected.position.y*=-1;
      reflected.lookAt(0,-1,-6);
      water.visible=false;
      renderer.setRenderTarget(reflection);
      renderer.render(world,reflected);
      renderer.setRenderTarget(null);
      water.visible=true;
    }
    renderer.render(world,camera);
  };
}
