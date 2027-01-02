import {models,tau} from "./models.js";
import {season} from "../stage-pass.js";

const {sin,cos}=Math;
const gold=[1.7,.58,.025],pink=[1.75,.026,.33],mint=[.024,1.55,1.42],purple=[.38,.07,1.2],
  ivory=[.9,.88,.83],dark=[.025,.016,.089],ink=[.004,.004,.02],bulb=[3.1,1.86,.66],
  pine=[.015,.27,.12],red=[1,.005,.022];
const neon=[mint,pink,gold,purple];

// A fixed seed keeps the two cherry3d APIs on the same particle paths.
// Instanced points share the web runtime's primitive stream with Orbit.
function particles(app,concert){
  const {bridge}=app,count=concert?1300:760;
  let seed=3847;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const particles=Array.from({length:count},()=>[rand(),rand(),rand(),rand()]);
  return (t,power,snow)=>{
    const buf=new Float32Array(bridge.exports.memory.buffer,bridge.state.db+16925760,count*16);
    const scale=innerHeight/720;
    for(let i=0;i<count;i++){
      const [a,b,c,v]=particles[i],o=i*16;
      const confetti=concert && i<440*power;
      const fall=confetti||snow;
      const size=scale*(fall?1.4+v*2:.5+1.2*v);
      buf[o]=(a-.5)*(fall?25:36)+.52*sin(t*(fall?1.7:.4)+i);
      buf[o+1]=fall ? 9-((b+t*(.07+.09*v)*(confetti?1.9:.52))%1)*18 :
        (b-.5)*18+.4*cos(t*.45+i);
      buf[o+2]=c*19-15;
      buf[o+3]=size;
      buf[o+4]=size*(confetti?2:1);
      buf[o+5]=0;
      buf[o+6]=confetti?t*2+i:0;
      buf[o+7]=4;
      const color=confetti?neon[i%4]:snow?ivory:concert?mint:bulb;
      const light=fall?1.7:.39+.37*sin(i+t*1.2);
      for(let k=0;k<3;k++)buf[o+8+k]=color[k]*light;
      buf[o+11]=1;
    }
    app.si()[8251]=count;
    app.si()[8284]|=2;
  };
}

function concert({mesh,group},id){
  const bars=Array.from({length:32},(_,i)=>mesh("box",neon[Math.floor(i/4)%4],0,0,0,.5));
  const arches=Array.from({length:6},(_,i)=>mesh("ring",neon[(i+id)%4],0,-2,-7-i,9+i*.7));
  const dancers=[-1,1].map(side=>{
    const robot=group(),accent=side>0?pink:mint;
    const part=robot.add;
    part("ball",ivory,0,.2,0,.74,.95,.62);
    part("ball",dark,0,.26,.38,.58,.63,.33);
    part("star",accent,0,.29,.74,.36);
    part("ball",ivory,0,1.66,0,1.14,.93,.87);
    part("ball",ink,0,1.66,.42,1,.71,.57);
    part("bead",accent,0,1.43,1,.19,.038,.023);
    part("box",dark,0,2.74,0,.054,.56,.054);
    part("bead",accent,0,3,0,.15);
    const eyes=[],arms=[];
    for(const d of [-1,1]){
      eyes.push(part("bead",accent,d*.34,1.8,.96,.09,.16,.066));
      part("ball",accent,d*1.09,1.66,0,.21,.45,.44);
      part("bead",dark,d*.37,-.69,0,.21,.52,.22);
      part("ball",ivory,d*.4,-1.1,.17,.41,.24,.48);
      const arm=mesh("ball",dark,0,0,0,.16,.61,.17);
      const hand=mesh("ball",ivory,0,0,0,.27);
      arms.push({arm,hand,d});
    }
    const mic=mesh("bead",accent,0,0,0,.23);
    const crown=mesh("star",gold,0,0,0,.36);
    const hat=mesh("cone",red,0,0,0,.75,1.07,.75);
    const trim=mesh("ball",ivory,0,0,0,.81,.16,.75);
    const pom=mesh("bead",bulb,0,0,0,.16);
    return (t,beat,power,snow)=>{
      const phase=beat+side*1.4;
      const x=side*(5.57+.27*cos(phase*.55)),y=-1.69+(.22+.34*power)*Math.abs(sin(phase));
      robot.move(x,y,.1,.11*sin(phase),-side*.21);
      for(const eye of eyes)eye.scale=[.09,cos(t*2.7+side)>.984?.025:.17,.066];
      for(const {hand,arm,d} of arms){
        const angle=1.38+.66*sin(phase+2*d)+.69*power;
        const dx=d*sin(angle),dy=-cos(angle);
        arm.position=[x+d*.61+dx*.55,y+.48+dy*.55,.31];
        arm.rotation=[0,0,d*angle];
        hand.position=[x+d*.61+dx*1.14,y+.48+dy*1.14,.41];
        if(d===-side)mic.position=[hand.position[0],hand.position[1]+.29,.49];
      }
      crown.visible=!snow && (power>.68||id===2);
      crown.position=[x,y+3.26,.3];
      for(const obj of [hat,trim,pom])obj.visible=snow;
      hat.position=trim.position=[x,y+2.35,.1];
      pom.position=[x,y+3.42,.1];
    };
  });
  const hero=group(),add=hero.add;
  const belts=[];
  if(id===0){
    add("ball",[.52,.12,.93],0,0,0,1.08);
    for(let i=0;i<4;i++)belts.push(mesh("ring",neon[i],0,0,0,1.26+i*.17));
    for(let i=0;i<6;i++)add("bead",neon[i%4],2.08*cos(i*tau/6),0,2.08*sin(i*tau/6),.125);
  }else if(id===1){
    add("ball",ink,0,0,0,1.58,1.58,.15);
    for(let j=0;j<8;j++)add("ring",j===7?mint:[.105,.062,.26],0,0,.165,.61+j*.139);
    add("ball",pink,0,0,.18,.56,.56,.055);
    add("bead",bulb,0,0,.26,.11);
    for(let j=0;j<3;j++)add("star",gold,1.03*cos(tau*j/3),1.03*sin(tau*j/3),.22,.23);
  }else if(id===2){
    add("ring",gold,0,0,0,1.55);
    add("star",gold,0,0,.1,1.32);
    add("star",bulb,0,0,.45,.82);
    for(let j=0;j<18;j++)add("bead",j%2?bulb:pink,1.41*cos(tau*j/18),1.41*sin(tau*j/18),0,.064);
  }
  return (t,power,snow)=>{
    const beat=t*(3.6+3.6*power);
    for(const dance of dancers)dance(t,beat,power,snow);
    const y=2.45+.19*sin(t*1.8);
    hero.move(0,y,-1,id===1?t:.18*sin(t),id===0?t*.58:.3*sin(t));
    belts.forEach((obj,i)=>{obj.position=[0,y,-1];obj.rotation=[1.25+.19*sin(t+i*.14),0,.36];});
    arches.forEach((obj,i)=>{obj.position=[0,-4+.42*sin(t*1.8+i),-7-i];});
    bars.forEach((b,i)=>{
      const h=.36+Math.abs(sin(beat+i*.44)+.4*cos(t*4+i))*(1.4+power);
      b.position=[(i-15.5)*.67,-4.45+h*.5,-4];
      b.scale=[.54,h,.36];
    });
  };
}

function lake({mesh,group},id,visitor){
  const lights=[];
  const trees=[pine,[.015,.16,.14],[.028,.42,.27]];
  // Layered granite shores leave the lake and the central captions unobstructed.
  for(const side of [-1,1]){
    for(let i=0;i<5;i++){
      const x=side*(7.6+i*1.6),z=.2-i*3.3;
      mesh("ball",[.042,.122,.16],x,-1.64,z,2.9,.76,2.38);
      mesh("ball",id===4?[.43,.18,.04]:[.07,.32,.088],x,-1.31,z,2.67,.53,2.21);
      for(let j=0;j<3;j++){
        const h=2.3+1.4*cos(i*3.7+j*5+side);
        const a=x+side*(j-1)*1.34;
        mesh("pine",trees[(i+j)%3],a,-.98,z-j*.37,h*.31,h,h*.31);
        if(j===1)lights.push(mesh("star",bulb,a,h-.9,z-j*.37,.21));
      }
    }
    for(let i=0;i<4;i++){
      const x=side*(4.68+i*.41),z=3.6+.27*sin(i*8);
      const reed=mesh("ball",trees[i%3],x,-2.44,z,.134,1.21+.37*sin(i*5),.14);
      reed.rotation=[0,0,side*(-.42+.27*i)];
    }
  }
  const ducks=[0,1,2].map(i=>{
    const {add,move}=group();
    const green=i===0?[.008,.31,.21]:gold;
    add("ball",i===0?ivory:gold,0,0,0,.57,.28,.37);
    add("ball",green,.37,.34,0,.27);
    add("bead",gold,.63,.27,.06,.17,.064,.13);
    add("bead",ink,.46,.43,.224,.038);
    add("ball",i===0?[.12,.18,.29]:bulb,-.13,.04,.25,.32,.16,.17);
    const cap=add("cone",red,.37,.49,0,.23,.46,.23);
    const wake=mesh("ring",[.2,.81,1.04],0,0,0,1);
    wake.rotation=[Math.PI/2,0,0];
    return (t,snow)=>{
      const x=(t*.43+10-i*1.52)%16-8,z=1.4-i*.36;
      const y=-1.63+.04*sin(t*3+i);
      move(x,y,z,.078*sin(3.5*t+i),-.15);
      cap.visible=snow;
      wake.position=[x-.14,y-.14,z];
      const spread=.83+.12*sin(2*t+i);
      wake.scale=[spread,spread,.54];
    };
  });
  const birds=[0,1,2,3].map(i=>[-1,1].map(d=>{
    const wing=mesh("ball",id===5?ivory:dark,0,0,0,.38,.047,.17);
    return t=>{
      const a=.21+.62*sin(t*5+i);
      wing.position=[(t*1.18+9+i*1.36)%29-14+d*.34*cos(a),3.6+sin(t*.65+i)*.5+.32*sin(a),-6-i];
      wing.rotation=[0,0,a*d];
    };
  })).flat();
  const ship=group();
  ship.add("ball",purple,0,0,0,1.2,.18,.63);
  ship.add("ball",mint,0,.13,0,.49,.36,.48);
  for(let i=-2;i<=2;i++)ship.add("bead",i%2?bulb:pink,i*.38,-.05,.56,.07);
  return (t,power,snow)=>{
    for(const duck of ducks)duck(t,snow);
    for(const bird of birds)bird(t);
    for(const star of lights)star.visible=snow;
    ship.visible(visitor && t<6);
    ship.move(-13+4.5*t,4+.32*sin(4*t),-5,.13*sin(3*t));
  };
}

function islands({mesh,group},id){
  const lamps=[];
  for(const side of [-1,1]){
    for(let i=0;i<3;i++){
      const x=side*(7.13+i*3.69),y=i===1?1.05*side:-2.37,z=-i*7.5;
      const rock=mesh("cone",id===7?[.072,.039,.2]:[.295,.107,.135],x,y,z,2.8,3.6,2.8);
      rock.rotation=[0,0,Math.PI];
      mesh("ball",pine,x,y,z,2.87,.61,2.84);
      for(let j=-1;j<=1;j++)mesh("pine",j===0?[.023,.61,.42]:pine,x+j*1.2,y+.34,z-.31,.66,1.67+(j===0?1.2:0),.66);
      for(let j=-1;j<=1;j++)lamps.push(mesh("bead",j===0?red:bulb,x+j*.49,y-.11, z+2.72,.1));
      for(let j=0;j<2;j++){
        const fall=mesh("box",j?[.064,.64,.84]:mint,x-side*(1.78+j*.27),y-3.4,z+1.71,.265,7.15,.11);
        fall.rotation=[0,0,-side*.034];
      }
    }
  }
  const balloons=Array.from({length:7},(_,i)=>{
    const balloon=group();
    const r=i<2?.92:.52+.29*sin(i*4);
    balloon.add("ball",[60+i%2,innerHeight,0],0,0,0,r,1.22*r,r);
    balloon.add("box",gold,0,-1.76*r,0,.4*r,.34*r,.42*r);
    balloon.add("bead",bulb,0,-1.24*r,0,.109*r);
    for(const d of [-1,1])balloon.add("box",dark,d*.19*r,-1.34*r,0,.026,.65*r,.026);
    const bow=balloon.add("box",red,0,-1.76*r,.22*r,.097*r,.36*r,.04*r);
    return (t,snow)=>{
      const d=i%2?1:-1;
      const x=i<2?d*(5.72+.7*sin(t*.27+i)):(t*.38+i*5.2)%26-13;
      balloon.move(x,i<2?2.76+.47*sin(i+t*.64):4.48+1.69*sin(i+t*.32),i<2?-1:-9-i,.11*cos(t*.58+i));
      bow.visible=snow;
    };
  });
  const rays=Array.from({length:3},(_,i)=>{
    const body=mesh("ball",mint,0,0,0,.21,.14,.68);
    const wings=[-1,1].map(d=>[d,mesh("ball",i===0?mint:[.03,.38,.54],0,0,0,.54,.069,.35)]);
    return t=>{
      const x=(t*1.5+12-1.4*i)%27-13.5,y=-2.68+.79*sin(t*.76+i),z=i*-1.3;
      body.position=[x,y,z];
      for(const [d,w] of wings){
        const a=.42*sin(t*3+i);
        w.position=[x+d*.47*cos(a),y+.47*sin(a),z];
        w.rotation=[0,0,a*d];
      }
    };
  });
  const leaves=Array.from({length:8},(_,i)=>mesh("bead",[gold,pine,mint,pink][i%4],0,0,0,.128,.33,.05));
  return (t,power,snow)=>{
    for(const lamp of lamps)lamp.visible=snow;
    for(const balloon of balloons)balloon(t,snow);
    for(const ray of rays)ray(t);
    leaves.forEach((l,i)=>{
      l.position=[((2.2*t+i*1.93)%13)-6.5,2.54*sin(t*.89+i*.93),6+sin(i+t)];
      l.rotation=[t*2+i,t*.82,t*2.4+i];
    });
  };
}

export function world(app,id,visitor){
  const isConcert=id<3||id===9;
  app.camera.fov=44*Math.PI/180;
  app.light({ambient:id===5||id===7?[.21,.23,.4]:[.48,.47,.56],
    direction:[-.41,.72,.72],color:id===5||id===7?[.41,.53,.78]:[1.06,.95,.91]});
  const sky=app.mesh({plane:[260,170],position:[0,0,-115],color:[20+id,innerHeight,0]});
  const rig=models(app);
  const animate=isConcert?concert(rig,id):id<6?lake(rig,id,visitor):islands(rig,id);
  const sparkle=particles(app,isConcert);
  return (t,power)=>{
    const snow=season()==="christmas";
    sky.setColor([20+id,innerHeight,t,1]);
    app.camera.target=[0,isConcert?-.25:0,0];
    app.camera.position=[.44*sin(t*.41),.38+.21*sin(t*.54),12.3+.3*cos(t*.6)];
    animate(t,power,snow);
    sparkle(t,power,snow);
  };
}
