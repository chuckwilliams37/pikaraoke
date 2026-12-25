import * as T from "three";

// No labels or sounds. Each visitor takes a different route through the valley.
export function visitors(world) {
  const sphere = new T.IcosahedronGeometry(1, 1);
  const group = (parent,x=0,y=0,z=0) => {
    const g=new T.Group();
    g.position.set(x,y,z);
    parent.add(g);
    return g;
  };
  function part(parent,color,x,y,z,w,h,d,glow=false) {
    const m=glow ? new T.MeshBasicMaterial({color}) : new T.MeshStandardMaterial({color,flatShading:true});
    const shape=new T.Mesh(sphere,m);
    shape.position.set(x,y,z);
    shape.scale.set(w,h,d);
    parent.add(shape);
    return shape;
  }
  const ship=group(world);
  part(ship,0x434470,0,0,0,.89,.16,.89);
  part(ship,0x97a6ce,0,.1,0,.68,.16,.68);
  part(ship,0x92ff9d,0,.41,0,.23,.25,.2,true);
  for (const side of [-1,1]) {
    part(ship,0x142534,side*.11,.44,.17,.056,.095,.036).rotation.z=-side*.43;
  }
  const dome=part(ship,0xb4fbff,0,.23,0,.42,.51,.42);
  dome.material.transparent=true;
  dome.material.opacity=.25;
  const bulbs=group(ship);
  for(let i=0;i<12;i++){
    const a=i*Math.PI/6;
    part(bulbs,i%2?0x55fff9:0xffd86b,Math.cos(a)*.83,0,Math.sin(a)*.83,.06,.05,.06,true);
  }

  const foot=group(world);
  const fur=0x382127;
  part(foot,fur,0,1.05,0,.39,.62,.3);
  part(foot,fur,0,1.67,.015,.27,.32,.22);
  part(foot,0x895039,0,1.62,.19,.19,.16,.094);
  const limbs=[];
  for(const d of [-1,1]){
    part(foot,0xffe6a3,d*.075,1.72,.271,.021,.023,.016,true);
    const arm=group(foot,d*.34,1.39,0);
    part(arm,fur,0,-.4,0,.148,.54,.165);
    part(arm,0x542b1e,0,-.86,0,.139,.17,.132);
    const leg=group(foot,d*.17,.77,0);
    part(leg,fur,0,-.32,0,.164,.46,.18);
    part(leg,fur,0,-.66,.11,.18,.115,.34);
    limbs.push({arm,leg,d});
  }

  const lake=group(world);
  const jade=0x177464;
  const curves=[];
  for(let i=0;i<3;i++){
    curves.push(part(lake,jade,-i*.55,.015,0,.31,.38-i*.067,.17));
  }
  part(lake,jade,.59,.31,0,.14,.53,.14).rotation.z=-.19;
  part(lake,jade,.76,.81,0,.25,.15,.15);
  part(lake,0xa2e290,.87,.76,0,.18,.084,.134);
  part(lake,0x081a26,.77,.87,.135,.04,.048,.035);
  for(let i=0;i<4;i++)part(lake,0xffb159,.47,.31+i*.15,0,.09,.07,.072);

  const balloon=group(world);
  const cord=new T.Mesh(new T.CylinderGeometry(.008,.008,.83,5),new T.MeshBasicMaterial({color:0x303042}));
  balloon.add(cord);
  part(balloon,0xff4973,0,.79,0,.34,.44,.34);
  part(balloon,0xffe8e1,-.13,.96,.26,.06,.104,.03);
  part(balloon,0xf9bb28,0,-.5,0,.27,.17,.18);
  part(balloon,0xffdb4a,.17,-.34,0,.153,.149,.14);
  part(balloon,0xf16a08,.32,-.37,0,.093,.048,.071);
  part(balloon,0x271f2e,.211,-.311,.121,.026,.026,.02);

  const cast=[ship,foot,lake,balloon];
  let pick=Math.floor(Math.random()*cast.length), first, current=-1, serial, remaining=1+Math.floor(Math.random()*3);
  return (t,id,forced)=>{
    if(serial!==id) {
      serial=id;
      current=-1;
      if(forced || --remaining<=0) {
        current=pick++ % cast.length;
        remaining=3+Math.floor(Math.random()*3);
      }
      first=t+(forced?.45:1.6+Math.random()*2.8);
    }
    const age=t-first;
    const u=age/4.6;
    cast.forEach((g,i)=>{g.visible=i===current && u>=0 && u<1;});
    if(u<0 || u>=1 || current<0) return;
    const fade=Math.min(1,u*7,(1-u)*7);
    if (current===0) {
      const flight=u<.46 ? -16+21*(1-(1-u/.46)**2) : 5+12*((u-.46)/.54)**3;
      ship.position.set(flight,5.4+.29*Math.sin(age*3)+3*u**9,-5);
      ship.rotation.z=.2*Math.cos(age*3);
      bulbs.rotation.y=t*3;
    } else if (current===1) {
      foot.position.set(-7.2+2*u,.44-.86*(1-fade),.24);
      foot.scale.setScalar(.8*fade);
      foot.rotation.y=1.15-.95*Math.sin(u*Math.PI)**8;
      limbs.forEach(({arm,leg,d})=>{
        arm.rotation.x=d*Math.sin(age*5)*.59;
        leg.rotation.x=-arm.rotation.x;
        arm.rotation.z=d*(.16+Math.sin(u*Math.PI)**10*(d>0?2.15+.25*Math.sin(age*10):0));
      });
    } else if(current===2) {
      lake.position.set(2.7+1.83*u,-1.14*(1-fade)+.054*Math.sin(age*4),-.9);
      curves.forEach((h,i)=>{h.position.y=.11*Math.sin(age*4+i);});
    } else {
      balloon.position.set(5+.59*Math.sin(age*1.6),-1+9*u,-.36);
      balloon.rotation.z=.18*Math.sin(t*3);
      balloon.scale.setScalar(fade*.82);
    }
  };
}
