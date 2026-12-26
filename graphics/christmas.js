// Christmas props are built lazily. All distances are local to the object being
// dressed, so a hat follows the duck's turn and presents sway with their balloon.
import * as T from "three";

const tau = Math.PI * 2;
const red = 0xde1638, green = 0x01825a, gold = 0xffbd3a, cream = 0xfff5df;
const jewels = [red, gold, 0x10dfbc, 0xff4a34, 0x57aaff, gold];
const paints = new Map();
function paint(color) {
  if (!paints.has(color)) paints.set(color, new T.MeshStandardMaterial({
    color, emissive:color, emissiveIntensity:.18, roughness:.36, metalness:.14
  }));
  return paints.get(color);
}
function place(parent, item, x=0, y=0, z=0, scale=1) {
  item.position.set(x,y,z);
  item.scale.setScalar(scale);
  parent.add(item);
  return item;
}
const group = (parent,...args) => place(parent,new T.Group(),...args);
const mesh = (parent,geometry,color,...args) =>
  place(parent,new T.Mesh(geometry,paint(color)),...args);

function beads(parent, dots, luminous=false) {
  const material = luminous ? new T.MeshBasicMaterial({fog:false}) :
    new T.MeshStandardMaterial({roughness:.19, metalness:.29, emissive:0x1f0b0b});
  const batch = new T.InstancedMesh(new T.SphereGeometry(1,14,9),material,dots.length);
  const matrix = new T.Matrix4(), color = new T.Color();
  dots.forEach(([x,y,z,r,c],i)=>{
    batch.setMatrixAt(i,matrix.makeScale(r,r,r).setPosition(x,y,z));
    batch.setColorAt(i,color.set(c));
  });
  parent.add(batch);
}

// Soft point sprites share one clock per world. Snow is entirely GPU-driven.
// In the sky theater its nearest depth is behind the screen.
function particles(parent, points, snow, clock) {
  const geo = new T.BufferGeometry();
  geo.setAttribute("position",new T.Float32BufferAttribute(points,3));
  const material = new T.ShaderMaterial({
    transparent:true, depthWrite:false, blending:snow ? T.NormalBlending : T.AdditiveBlending,
    uniforms:{clock}, defines:{SNOW:snow?1:0},
    vertexShader:`
      uniform float clock;
      varying float intensity;
      void main(){
        float seed=fract(sin(dot(position,vec3(12.27,45.17,3.97)))*4235.);
        vec3 p=position;
        #if SNOW
          p.y=mod(p.y-clock*(.37+seed*.81),16.)-6.;
          p.x+=.57*sin(clock*.68+seed*31.)+.28*cos(clock*.4+p.y);
          intensity=.32+seed*.52;
        #else
          intensity=.68+.28*cos(clock*2.4+seed*24.);
        #endif
        vec4 eye=modelViewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*eye;
        #if SNOW
          gl_PointSize=clamp((24.+32.*seed)/max(1.,-eye.z),1.,11.);
        #else
          gl_PointSize=clamp(510.*intensity/max(1.,-eye.z),4.,62.);
        #endif
      }`,
    fragmentShader:`
      varying float intensity;
      void main(){
        float r=length(gl_PointCoord-.5)*2.;
        #if SNOW
          gl_FragColor=vec4(.94,.98,1.,intensity*(1.-smoothstep(.24,1.,r)));
        #else
          gl_FragColor=vec4(1.,.66,.19,intensity*pow(max(0.,1.-r),3.6));
        #endif
      }`
  });
  const field = new T.Points(geo, material);
  field.frustumCulled=false;
  parent.add(field);
  return field;
}

function snowfall(parent, clock, count, near) {
  const points=[];
  for (let i=0;i<count;i++) points.push(38*(Math.random()-.5),Math.random()*16,near-Math.random()*22);
  return particles(parent,points,true,clock);
}

function hat(parent, side) {
  // Bend the cone over one ear and taper toward the pom-pom.
  const cap = new T.ConeGeometry(1,1,48,24,true);
  const p = cap.attributes.position;
  for (let i=0; i<p.count; i++) {
    const v = p.getY(i)+.5;
    p.setXYZ(i,p.getX(i)+side*1.04*v*v,.12+v*(2.24-1.63*v),p.getZ(i)*.73+.14*v);
  }
  cap.computeVertexNormals();
  mesh(parent,cap,red);
  const trim = mesh(parent,new T.TorusGeometry(.89,.185,14,64),cream);
  trim.rotation.x=Math.PI/2;
  trim.scale.y=.74;
  const fur=[];
  for (let i=0;i<36;i++) {
    const a=i*tau/36;
    fur.push([.92*Math.cos(a),.018*Math.sin(a*5),.65*Math.sin(a),.184,cream]);
  }
  beads(parent,fur);
  return mesh(parent,new T.SphereGeometry(.235,24,16),cream,side*1.04,.61,.14);
}

function bow(parent,color) {
  for (const d of [-1,1]) {
    const curve=new T.CatmullRomCurve3([
      new T.Vector3(),new T.Vector3(.33*d,.23,0),new T.Vector3(.48*d,.085,0),
      new T.Vector3(.32*d,-.045,.02),new T.Vector3(0,0,.04)
    ]);
    mesh(parent,new T.TubeGeometry(curve,24,.06,10),color);
  }
  mesh(parent,new T.SphereGeometry(.12,16,12),color,0,.018,.052);
}

function gift(color) {
  const box=new T.Group();
  mesh(box,new T.BoxGeometry(.94,.82,.94),color,0,.41,0);
  mesh(box,new T.BoxGeometry(1,.21,1),color,0,.75,0);
  for (const side of [true,false]) {
    mesh(box,new T.BoxGeometry(side ? .15 : 1.01,.86,side ? 1.01 : .15),gold,0,.43,0);
  }
  bow(group(box,0,.88,0),gold);
  return box;
}

function star(parent,x,y,z,r) {
  const outline=new T.Shape();
  for(let j=0;j<10;j++){
    const a=tau*j/10,s=j%2 ? .47*r : r;
    outline[j?"lineTo":"moveTo"](s*Math.sin(a),s*Math.cos(a));
  }
  outline.closePath();
  const shape = new T.ExtrudeGeometry(outline,{depth:.17*r, bevelThickness:.06*r, bevelSize:.07*r, bevelSegments:2});
  const top = mesh(parent,shape,gold,x,y,z);
  place(top,new T.Mesh(shape,new T.MeshBasicMaterial({color:0xfff3a1})),0,0,.18*r,.76);
}

function pine(clock) {
  const tree=new T.Group(), bulbs=[], balls=[], glow=[];
  mesh(tree,new T.CylinderGeometry(.15,.21,.9,12),0x713625,0,.45,0);
  for(let j=0;j<4;j++) {
    const y=.54+j*.86, r=1.38-j*.245, h=1.98-j*.16;
    // A scalloped skirt of snow over each tier of branches.
    for (const snow of [false,true]) {
      const tier = new T.ConeGeometry(r,h,48,12);
      const p=tier.attributes.position;
      for(let i=0;i<p.count;i++){
        const a=Math.atan2(p.getX(i),p.getZ(i)), f=.5-p.getY(i)/h;
        const edge=.5+.5*Math.cos(12*a+j);
        const scale=1+.048*edge+(snow ? .028 : 0);
        p.setXYZ(i,p.getX(i)*scale,p.getY(i)+f*(.12*edge+(snow ? .32+.2*edge : 0)),p.getZ(i)*scale);
      }
      tier.computeVertexNormals();
      mesh(tree,tier,snow?0xe4faff:[0x035746,0x00694b,0x08785d,green][j],0,y+h/2,0).rotation.y=j*.47;
    }
    const n=36-5*j;
    for (let i=0;i<n;i++) {
      const a=tau*i/n, drop=.12*(1+Math.cos(4*a+j));
      const d=r*(1.11-drop/h), x=d*Math.sin(a), z=d*Math.cos(a);
      bulbs.push([x,y+.21+drop,z,.053,0xffee99]);
      glow.push(x,y+.21+drop,z);
      if(i%3===1) balls.push([x,y+.045+drop,z,.123,jewels[(Math.floor(i/3)+j)%jewels.length]]);
    }
  }
  beads(tree,balls);
  beads(tree,bulbs,true);
  star(tree,0,4.88,0,.4);
  glow.push(0,4.88,.19);
  particles(tree,glow,false,clock);
  return tree;
}

function concert({stage,robots,arches,saturn,record,medal},attach) {
  const clock={value:0}, aisle=attach(stage);
  snowfall(aisle,clock,440,2.4);
  const poms=robots.map(({head,side})=>hat(group(attach(head),0,.69,0,1.04),side));
  for(const side of [-1,1]) {
    const stack=group(aisle,side*3.9,-2.9,.7);
    stack.rotation.y=-side*.42;
    place(stack,gift(red),0,0,0,.82);
    place(stack,gift(green),-side*.8,0,.13,.62).rotation.y=side*.64;
  }
  // Saturn becomes a glass ornament. The record wears a spinning wreath
  // and the star spins inside a halo of alternating ruby and emerald lights.
  const hanger=attach(saturn);
  mesh(hanger,new T.CylinderGeometry(.21,.26,.19,24),gold,0,1.09,0);
  mesh(hanger,new T.TorusGeometry(.16,.032,10,24),gold,0,1.32,0);
  bow(group(hanger,0,1.14,.22,1.18),red);
  const wreath=attach(record), halo=attach(medal);
  mesh(wreath,new T.TorusGeometry(1.28,.145,12,64),green,0,0,.13);
  const gems=[],lights=[];
  for(let i=0;i<48;i++){
    const a=tau*i/48,x=Math.cos(a),y=Math.sin(a);
    gems.push([1.28*x,1.28*y,.245,i%2 ? .07 : .096,[red,0x25ac73,gold,0x078847][i%4]]);
    lights.push([1.54*x,1.54*y,.1,.092,[red,cream,green,cream][i%4]]);
  }
  beads(wreath,gems);
  beads(halo,lights,true);
  bow(group(wreath,0,-1.22,.38),red);
  return t=>{
    clock.value=t;
    robots.forEach(({crown},i)=>{
      crown.visible=false;
      poms[i].position.y=.58+.068*Math.sin(t*4+i);
    });
    arches.forEach((arc,i)=>arc.material.color.set([red,gold,green][i%3]));
  };
}

function valley({world,ducks},attach) {
  const bank=attach(world), clock={value:0}, tree=pine(clock);
  const snow=snowfall(bank,clock,1250,6);
  const drift=new T.IcosahedronGeometry(1,2);
  for (const d of [-1,1]) {
    const ledge=mesh(bank,drift,0x465366,d*6.34,-.1,-.65);
    ledge.scale.set(1.79,.41,1.29);
    const cap=mesh(bank,drift,0xdbf3ff,d*6.34,.18,-.65);
    cap.scale.set(1.73,.22,1.23);
    place(bank,tree.clone(),d*6.08,.31,-.65,.97);
    place(bank,tree.clone(),d*10.9,.45,-5.8,.77);
    place(bank,tree.clone(),d*10.1,.49,-10.5,.6);
  }
  ducks.forEach(({duck},i)=>{
    const cap=group(attach(duck),.25,.55,0,.195);
    cap.rotation.y=i ? .17 : -.27;
    hat(cap,-1);
  });
  return (t,mode)=>{
    clock.value=t;
    snow.position.x=Math.sin(t*.32)*.9;
    snow.geometry.setDrawRange(0,[900,1050,1250][mode]);
  };
}

function skyway({world,islands,balloons,theater,panel},attach) {
  const clock={value:0}, tree=pine(clock);
  snowfall(attach(world),930,-1);
  const parcels=[gift(red),gift(green)];
  const swings=balloons.map((balloon,i)=>{
    const hook=group(attach(balloon),0,-1.79,0);
    mesh(hook,new T.CylinderGeometry(.025,.025,.41,8),gold,0,-.19,0);
    place(hook,parcels[i%2].clone(),0,-1.22,0,.78);
    return hook;
  });
  const strand=[],glow=[];
  for(let i=0;i<45;i++){
    const a=tau*i/45,x=1.87*Math.sin(a),y=-.13+.093*Math.cos(a*7),z=1.29*Math.cos(a);
    strand.push([x,y,z,.052,[red,0xffdd80,0x86ffcb][i%3]]);
    if(i%3===1) glow.push(x,y,z);
  }
  islands.forEach(({base},i)=>{
    const island=attach(base);
    beads(island,strand,true);
    particles(island,glow,false,clock);
    if (i%4<2) place(island,tree.clone(),i<4 ? .65 : -.65,.21,.73,i%4 ? .36 : .52);
  });
  const corners=[-1,1].map(d=>{
    const knot=attach(theater);
    bow(knot,red);
    mesh(knot,new T.SphereGeometry(.112,16,10),gold,0,-.12,.1);
    knot.rotation.z=-d*.35;
    return knot;
  });
  return (t,mode,film)=>{
    clock.value=t;
    swings.forEach((hook,i)=>hook.rotation.z=.18*Math.sin(t*1.47+i));
    if (film) corners.forEach((k,i)=>{
      k.position.set((i?1:-1)*(.12+panel.scale.x/2),.12+panel.scale.y/2,.19);
      k.scale.setScalar(.79);
    });
  };
}

export const christmas={concert,valley,skyway};
