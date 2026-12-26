// A drifting archipelago above the clouds. All resources are shared across trips.
import * as T from "three";
import {seasonLayer} from "./seasons.js";
import {mergeGeometries} from "three/examples/jsm/utils/BufferGeometryUtils.js";

export function skyway() {
  const world=new T.Scene(), tau=2*Math.PI;
  let seed=462;
  const rand=()=> (seed=seed*16807%2147483647)/2147483647;
  const clock={value:0}, dusk={value:0};
  const vertexShader=`
    varying vec2 st;
    void main(){st=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
  `;
  function shader(fragmentShader,transparent=false){
    return new T.ShaderMaterial({uniforms:{clock,dusk},vertexShader,
      fragmentShader:"varying vec2 st; uniform float clock,dusk;\n"+fragmentShader,
      side:T.DoubleSide,transparent,depthWrite:!transparent});
  }
  function put(parent,obj,x=0,y=0,z=0){
    obj.position.set(x,y,z); parent.add(obj); return obj;
  }
  const group=(p,...xyz)=>put(p,new T.Group(),...xyz);
  const mesh=(p,g,m,...xyz)=>put(p,new T.Mesh(g,m),...xyz);
  const flat=color=>new T.MeshBasicMaterial({color});
  const paint=color=>new T.MeshStandardMaterial({color,flatShading:true});
  const quad=new T.PlaneGeometry(), orb=new T.IcosahedronGeometry(1,1), cone=new T.ConeGeometry(1,1,7).toNonIndexed();
  const cube=new T.BoxGeometry();
  const sky=mesh(world,quad,shader(`
    float hash(vec2 p){vec3 a=fract(p.xyx*.1031);a+=dot(a,a.yzx+33.33);return fract((a.x+a.y)*a.z);}
    float noise(vec2 p){vec2 f=fract(p),i=floor(p);f=f*f*(3.-2.*f);
      return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
    float cloud(vec2 p){return noise(p)*.53+noise(p*2.1)*.27+noise(p*4.4)*.13+noise(p*9.2)*.07;}
    void main(){
      vec2 p=(st-.5)*vec2(3.4,1.6);
      float t=clock*.035;
      float h=smoothstep(-.19,.54,p.y);
      vec3 dark=mix(vec3(.14,.37,.55),vec3(.025,.022,.18),h);
      vec3 light=mix(vec3(1.,.58,.39),vec3(.16,.13,.56),h);
      vec3 c=mix(light,dark,dusk);
      vec2 sun=p-vec2(.48,.24);
      float r=length(sun);
      c+=mix(vec3(1.,.56,.15),vec3(.19,.44,.53),dusk)*(.62*exp(-r*6.)+.34*exp(-r*23.));
      float disc=1.-smoothstep(.099,.101,r);
      disc*=mix(1.,smoothstep(.080,.082,length(sun-vec2(.039,.026))),dusk);
      c=mix(c,mix(vec3(1.,.95,.72),vec3(.9,1.,1.),dusk),disc);
      vec2 stars=p*80.;
      float pin=hash(floor(stars));
      c+=step(.954,pin)*(1.-smoothstep(.005,.105,length(fract(stars)-.5)))*(.6+.4*sin(clock*2.+pin*710.))*h;
      float arc=p.y-.29-.07*sin(6.*p.x+t*4.)-.05*sin(9.*p.x-t*3.);
      c+=dusk*vec3(.05,.79,.62)*exp(-abs(arc)*16.)*(.35+.65*noise(vec2(p.x*46.+t,1.)))*smoothstep(-.06,.02,arc);
      for(int i=0;i<4;i++){
        float f=float(i);
        float n=cloud(vec2(p.x*4.+t*(1.+f)+f*8.,p.y*6.+f));
        float edge=p.y+.06+f*.112-n*.255;
        vec3 shade=mix(vec3(.59,.21,.49),vec3(.055,.045,.29),dusk)*(.98-f*.15);
        vec3 rim=mix(vec3(1.,.84,.67),vec3(.24,.88,.95),dusk);
        vec3 bank=mix(shade,rim,.86*exp(-abs(edge)*16.)+.13*n);
        c=mix(c,bank,1.-smoothstep(-.01,.012,edge));
      }
      gl_FragColor=vec4(c,1.);
    }`),0,0,-38);
  sky.scale.set(138,65,1);
  const hemi=put(world,new T.HemisphereLight(0xffecf7,0x986ff5,2));
  put(world,new T.DirectionalLight(0xffdb98,3.1),6,7,-3);
  put(world,new T.DirectionalLight(0xffc5d2,1.1),-5,4,5);
  world.fog=new T.FogExp2(0xff9584,.026);
  const waterfall=shader(`
    void main(){
      float x=st.x,v=st.y;
      float stripes=sin(floor(x*34.)*65.+clock*4.+sqrt(1.001-v)*24.);
      vec3 water=mix(vec3(.09,.55,.92),vec3(.76,1.,1.),.55+.30*stripes+.13*sin(x*70.));
      gl_FragColor=vec4(water,smoothstep(.06,.72,v)*(.78+.21*stripes)*(1.-smoothstep(.38,.5,abs(x-.5))));
    }`,true);
  const islands=[];
  function island(x,y,z,size){
    const base=group(world,x,y,z), parts=[];
    base.scale.setScalar(size);
    function part(geo,color,x,y,z,a,b,c,roll=0){
      const g=geo.clone();
      g.deleteAttribute("uv");
      g.scale(a,b,c).rotateZ(roll).translate(x,y,z);
      const rgb=[],col=new T.Color(color);
      for(let i=0;i<g.attributes.position.count;i++) rgb.push(col.r,col.g,col.b);
      g.setAttribute("color",new T.Float32BufferAttribute(rgb,3));
      parts.push(g);
    }
    part(orb,0x413363,0,-.45,0,1.8,.66,1.22);
    for(let j=0;j<18;j++){
      const a=j*tau/18,h=.6+rand()*1.55;
      part(cone,[0x354063,0x5d3a76,0x285474][j%3],1.1*Math.sin(a),-.45-h*.45,.76*Math.cos(a),.47,h,.49,Math.PI+.28*Math.sin(a));
    }
    part(orb,0x289c72,0,0,0,1.87,.31,1.25);
    for(let j=0;j<28;j++){
      const a=j*tau/28,xx=Math.cos(a)*1.59,zz=Math.sin(a);
      if(Math.abs(xx)<.43 && zz>0) continue;
      part(orb,[0x86ca59,0x269369,0x00a49b][j%3],xx,.08,zz,.3,.13+rand()*.24,.27);
      if(j%3===0) part(orb,0xff8474,xx,.33,zz,.13,.14,.13);
    }
    for(let j=0;j<13;j++){
      const xx=(rand()-.5)*2.6,zz=-rand()*.72,h=.5+rand()*1.8;
      part(cone,0x692f50,xx,h*.3,zz,.08,h*.67,.08);
      for(let k=0;k<3;k++) part(cone,[0x075c64,0x118578,0x3eb073][k],xx,h*(.49+k*.21),zz,.22*h,.57*h,.22*h);
    }
    mesh(base,mergeGeometries(parts),paint(0xffffff)).material.vertexColors=true;
    mesh(base,quad,waterfall,0,-2.27,1.29).scale.set(.62,4.97,1);
    mesh(base,quad,flat(0x7afaff),0,.298,.61).rotation.x=-Math.PI/2;
    islands.push({base,y});
  }
  for(let side of [-1,1]){
    island(side*7.68,-1.6,-.8,1.16);
    island(side*11.8,side*1.3-1.3,-10,1.65);
    island(side*7.8,-2.6,-17,1.05);
    island(side*17,3,-24,1.43);
  }
  const gold=paint(0xffbc48), light=flat(0xffed9d), dark=paint(0x351842);
  const balloons=[];
  for(let i=0;i<10;i++){
    const b=group(world);
    const profile=[];
    for(let j=0;j<=22;j++){
      const a=j*Math.PI/22;
      profile.push(new T.Vector2(Math.max(.01,Math.sin(a)*(.91-.2*Math.cos(a))),-1.2*Math.cos(a)));
    }
    const g=new T.LatheGeometry(profile,80), pos=g.attributes.position,colors=[];
    for(let j=0;j<pos.count;j++){
      const lane=Math.floor(j/23), v=j%23;
      const f=1+.052*Math.sin(lane*Math.PI/5);
      pos.setXYZ(j,pos.getX(j)*f,pos.getY(j),pos.getZ(j)*f);
      const c=new T.Color(v===8||v===15 ? 0xffbf47 : lane%10<5 ? [0xe23065,0x129cab,0xf46633,0x7638a9][i%4] : 0xffdf9f);
      colors.push(c.r,c.g,c.b);
    }
    g.setAttribute("color",new T.Float32BufferAttribute(colors,3));
    mesh(b,g,new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide}));
    mesh(b,new T.CylinderGeometry(.21,.16,.31,10),gold,0,-1.67,0);
    mesh(b,orb,light,0,-1.23,0).scale.set(.095,.18,.095);
    for(let side of [-1,1]) mesh(b,cube,dark,.19*side,-1.29,0).scale.set(.022,.56,.022);
    b.scale.setScalar(i<2 ? .76 : .4+rand()*.54);
    balloons.push(b);
  }
  // Mantas travel in a loose formation. Wing motion lags behind the leading edge.
  const rays=[];
  for(let i=0;i<5;i++){
    const base=group(world);
    const g=new T.PlaneGeometry(2,2,40,12),p=g.attributes.position, colors=[];
    for(let j=0;j<p.count;j++){
      const x=p.getX(j), v=p.getY(j), r=Math.abs(x);
      p.setXYZ(j,x,.05*(1-v*v),v*(.39-.365*r)+.15*r*r);
      const c=new T.Color(r>.94||v<-.82 ? 0x78ffff : (j%7===0 ? 0x52a9c2:0x18517a));
      colors.push(c.r,c.g,c.b);
    }
    g.setAttribute("color",new T.Float32BufferAttribute(colors,3));
    mesh(base,g,new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide}));
    const spine=new T.CatmullRomCurve3([new T.Vector3(0,0,.3),new T.Vector3(.04,-.1,.75),new T.Vector3(.13,.05,1.24)]);
    mesh(base,new T.TubeGeometry(spine,16,.012,5),flat(0x62ebff));
    base.scale.setScalar(i===0?1.1:.61);
    rays.push({base,p});
  }
  const motes=new T.BufferGeometry(), coords=[];
  for(let i=0;i<800;i++) coords.push((rand()-.5)*34,rand()*15-7.5,rand()*18-14);
  motes.setAttribute("position",new T.Float32BufferAttribute(coords,3));
  const dust=put(world,new T.Points(motes,new T.PointsMaterial({color:0xffeb8b,size:.036,transparent:true,opacity:.8})));
  // Wind gusts carry individual curled, two-tone leaves through the foreground.
  const leaves=[];
  const leafGeo=new T.PlaneGeometry(1,1,8,16);
  const lp=leafGeo.attributes.position;
  for(let i=0;i<lp.count;i++){
    const x=lp.getX(i),y=lp.getY(i);
    lp.setXYZ(i,x*.65*Math.cos(Math.PI*y),y,.16*Math.abs(x)+.42*y*y);
  }
  leafGeo.computeVertexNormals();
  for(let i=0;i<15;i++){
    const material=paint([0xabdf37,0xffae32,0x34e386,0xff5a55,0xe2fa69][i%5]);
    material.side=T.DoubleSide;
    leaves.push(mesh(world,leafGeo,material));
  }
  // The film stays at its original aspect ratio, with real depth on the trim.
  const theater=group(world);
  const panel=mesh(theater,quad,flat(0xffffff),0,0,.11);
  const rim=mesh(theater,cube,gold);
  const mat=mesh(theater,cube,dark,0,0,.05);
  const lights=new T.InstancedMesh(orb,light,84);
  theater.add(lights);
  let film,texture;
  function mount(video){
    if(video===film) return;
    texture?.dispose();
    film=video;
    texture=null;
    panel.material.map=null;
    if(!video) return;
    texture=new T.VideoTexture(video);
    texture.colorSpace=T.SRGBColorSpace;
    panel.material.map=texture;
    panel.material.needsUpdate=true;
  }
  const decorate = seasonLayer("skyway",{world,islands,balloons,theater,panel});
  function draw(renderer,camera,t,night,video){
    clock.value=t; dusk.value=night;
    sky.position.copy(camera.position).z=-38;
    world.fog.color.set(night?0x392479:0xff9575);
    hemi.intensity=night?1.25:2.1;
    camera.position.set(.57*Math.sin(t*.29),.24*Math.sin(t*.46),12.6+.34*Math.sin(t*.33));
    camera.lookAt(0,0,0);
    islands.forEach(({base,y},i)=>{
      base.position.y=y+.23*Math.sin(t*.61+i*2);
      base.rotation.y=.13*Math.cos(t*.32+i);
    });
    balloons.forEach((b,i)=>{
      const s=i%2?1:-1;
      b.position.set(s*(i<2?7.63:4+i*1.3)+Math.sin(t*.22+i)*1.15,
        i<2?2.55+.64*Math.sin(t*.34+i*2):3+4*Math.cos(t*.21+i*2.6),i<2?-1:-5-i*2);
      b.rotation.set(.06*Math.cos(t+i),t*.24+i,.105*Math.sin(t*.6+i));
    });
    rays.forEach(({base,p},i)=>{
      const a=t*.18-i*.14;
      base.position.set(15*Math.sin(a),4.5+Math.sin(a*3+i)*.58,-5-4*Math.cos(a)-i*.75);
      base.rotation.set(.4,-Math.PI/2-a,.21*Math.sin(a*3));
      for(let j=0;j<p.count;j++){
        const r=Math.abs(p.getX(j));
        p.setY(j,.06*(1-r)+r*r*.46*Math.sin(t*2.7-i-r*2-p.getZ(j)*3));
      }
      p.needsUpdate=true;
    });
    dust.visible=!video;
    dust.position.set(Math.sin(t*.41),Math.sin(t*.27),Math.cos(t*.35));
    dust.rotation.z=t*.009;
    leaves.forEach((leaf,i)=>{
      const phase=((t+i*.28)%19)/5;
      leaf.visible=phase<=1;
      if (!leaf.visible) return;
      const a=t*2.4+i*1.72,side=i%2?1:-1;
      leaf.position.set(side*(6.3-3.68*Math.sin(phase*3.14)+.54*Math.cos(a)),4.7-9.4*phase+.44*Math.sin(a),3.5+Math.sin(a));
      leaf.rotation.set(t*3+i,a*.77,a+Math.sin(a));
      leaf.scale.setScalar(.2+.19*(i%4)/3);
    });
    theater.visible=!!video;
    if(video){
      const aspect=video.videoWidth/video.videoHeight;
      const w=Math.min(camera.aspect*5.7,5.74*aspect),h=w/aspect;
      theater.position.set(.07*Math.sin(t*.42),.88+.075*Math.sin(t*.9),0);
      theater.rotation.y=.04*Math.sin(t*.48);
      panel.scale.set(w,h,1); rim.scale.set(w+.39,h+.39,.15); mat.scale.set(w+.32,h+.32,.095);
      const pose=new T.Object3D();
      for(let j=0;j<84;j++){
        const side=j%2?1:-1;
        pose.position.set(j<52 ? (Math.floor(j/2)/25-.5)*(w+.2) : side*(w+.2)/2,
          j<52 ? side*(h+.2)/2 : (Math.floor((j-52)/2)/15-.5)*(h+.2),.13);
        pose.scale.setScalar(.033+.009*Math.cos(t*4+j*.42));
        pose.updateMatrix(); lights.setMatrixAt(j,pose.matrix);
      }
      lights.instanceMatrix.needsUpdate=true;
    }
    decorate(t,night,video);
    renderer.render(world,camera);
  }
  return {draw,mount};
}
